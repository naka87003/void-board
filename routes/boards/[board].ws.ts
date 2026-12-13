import { db } from "void/db";
import { defineRoom, type RoomController } from "void/ws";
import { activeBoard, findBoard } from "../../db/boards";
import { boards } from "../../db/schema";
import {
  BOARD_DELETED_CLOSE_CODE,
  clientMessage,
  DEFAULT_BOARD_TITLE,
  idPattern,
  MAX_ITEMS,
  sameItemContent,
  sameLineGeometry,
  serverMessage,
  validItemPosition,
  type BoardItem,
  type ServerMessage,
} from "../../shared/board";

const itemPrefix = "item:";
const deletingRooms = new WeakSet<DurableObjectStorage>();

async function readItems(storage: DurableObjectStorage) {
  const items = await storage.list<BoardItem>({ prefix: itemPrefix });

  return [...items.values()];
}

async function readBoard(storage: DurableObjectStorage, boardId: string) {
  const [board, items] = await Promise.all([findBoard(boardId), readItems(storage)]);
  if (!board || deletingRooms.has(storage)) return;

  return { title: board.title, items };
}

async function notifyPeers(
  room: Pick<RoomController, "getConnections">,
  message: ServerMessage,
  excludedPeer?: string,
) {
  // A closing socket must not interrupt notifications to the rest of the room.
  await Promise.allSettled(
    Array.from(room.getConnections(), async (connection) => {
      if (connection.id !== excludedPeer) await connection.send(message);
    }),
  );
}

export default defineRoom({
  messages: { client: clientMessage, server: serverMessage },

  actions: {
    async getItems(ctx) {
      const items = await readItems(ctx.storage);

      return deletingRooms.has(ctx.storage) ? null : items;
    },

    async setTitle(ctx, name: string) {
      const title = name || DEFAULT_BOARD_TITLE;

      const updated = await db
        .update(boards)
        .set({ title })
        .where(activeBoard(ctx.params.board))
        .returning({ id: boards.id });

      if (updated.length === 0) return false;
      await notifyPeers(ctx.room, { type: "board.title", title });

      return true;
    },

    async deleteBoard(ctx) {
      // Discard socket events that are still queued while the connections close.
      deletingRooms.add(ctx.storage);
      await Promise.allSettled(
        Array.from(ctx.room.getConnections(), async (connection) => {
          try {
            await connection.send({ type: "board.deleted" });
          } finally {
            connection.close(BOARD_DELETED_CLOSE_CODE, "Board deleted");
          }
        }),
      );
      await ctx.storage.deleteAll();
    },
  },

  onBeforeConnect(ctx) {
    if (!idPattern.test(ctx.params.board)) {
      return new Response("Board not found", { status: 404 });
    }
  },

  async onConnect(ctx) {
    const board = await readBoard(ctx.storage, ctx.params.board);

    if (!board) {
      ctx.connection.setState("deleted");
      await ctx.connection.send({ type: "board.deleted" });
      ctx.connection.close(BOARD_DELETED_CLOSE_CODE, "Board deleted");

      return;
    }

    await ctx.connection.send({ type: "board.snapshot", ...board });
    await ctx.room.broadcast({ type: "presence.request" }, [ctx.connection.id]);
  },

  async onClose(ctx) {
    if (deletingRooms.has(ctx.storage)) return;
    await ctx.room.broadcast({ type: "presence.left", peer: ctx.connection.id }, [
      ctx.connection.id,
    ]);
  },

  async onMessage(ctx, event) {
    if (ctx.connection.state === "deleted" || deletingRooms.has(ctx.storage)) {
      ctx.connection.close(BOARD_DELETED_CLOSE_CODE, "Board deleted");

      return;
    }

    const peer = ctx.connection.id;

    switch (event.type) {
      case "board.sync": {
        let board;

        try {
          board = await readBoard(ctx.storage, ctx.params.board);
        } catch (error) {
          console.error("Unable to read board", error);
          await ctx.connection.send({
            type: "board.error",
            reason: "storage",
            requestId: event.requestId,
          });

          return;
        }

        if (!board) {
          ctx.connection.close(BOARD_DELETED_CLOSE_CODE, "Board deleted");

          return;
        }

        await ctx.connection.send({
          type: "board.snapshot",
          ...board,
          requestId: event.requestId,
        });

        return;
      }

      case "presence.cursor":
      case "presence.drag":
      case "presence.drag-cancelled":
        await ctx.room.broadcast({ ...event, peer }, [peer]);

        return;
    }

    const id = event.type === "item.add" ? event.item.id : event.id;
    const key = itemPrefix + id;
    const requestId = event.requestId;

    let result;

    try {
      // Keep the capacity check and each item change atomic across live connections.
      result = await ctx.storage.transaction(async (txn) => {
        if (deletingRooms.has(ctx.storage)) return;

        if (event.type === "item.remove") {
          await txn.delete(key);

          return { type: "item.removed", id } as const;
        }

        const existing = await txn.get<BoardItem>(key);

        if (event.type === "item.add" || event.type === "item.reorder") {
          const adding = event.type === "item.add";
          if (adding && existing) return { type: "item.updated", item: existing } as const;
          const item = adding ? event.item : existing;
          if (!item) return { type: "board.error", reason: "missing" } as const;
          const items = await txn.list<BoardItem>({ prefix: itemPrefix, limit: MAX_ITEMS });

          if (adding && items.size >= MAX_ITEMS) {
            return { type: "board.error", reason: "full" } as const;
          }

          const toBack = event.type === "item.reorder" && event.direction === "back";
          let edge = 0;

          for (const other of items.values()) {
            if (other.id === id) continue;
            const order = other.stackOrder ?? 0;
            edge = toBack ? Math.min(edge, order) : Math.max(edge, order);
          }

          const stackOrder = edge + (toBack ? -1 : 1);

          if (existing?.stackOrder === stackOrder) {
            return { type: "item.updated", item: existing } as const;
          }

          const updated = { ...item, stackOrder };
          await txn.put(key, updated);

          return { type: "item.updated", item: updated } as const;
        }

        if (!existing) return { type: "board.error", reason: "missing" } as const;

        if (event.type === "item.move") {
          const item = { ...existing, x: event.x, y: event.y };

          if (!validItemPosition(item, item.kind === "line" ? item : undefined)) {
            return { type: "board.error", reason: "position" } as const;
          }

          await txn.put(key, item);

          return { type: "item.updated", item, movedBy: peer } as const;
        }

        if (event.type === "item.resize") {
          if (existing.kind !== "line") return { type: "board.error", reason: "kind" } as const;

          if (sameLineGeometry(existing, event.geometry)) {
            return { type: "item.updated", item: existing, movedBy: peer } as const;
          }

          if (!sameLineGeometry(existing, event.base)) {
            return { type: "board.error", reason: "conflict" } as const;
          }

          const item = { ...existing, ...event.geometry };
          await txn.put(key, item);

          return { type: "item.updated", item, movedBy: peer } as const;
        }

        if (event.content.kind !== existing.kind) {
          return { type: "board.error", reason: "kind" } as const;
        }

        if (sameItemContent(existing, event.content)) {
          return { type: "item.updated", item: existing } as const;
        }

        if (event.baseContent && !sameItemContent(existing, event.baseContent)) {
          return { type: "board.error", reason: "conflict" } as const;
        }

        let item;

        if (event.content.kind !== "line") {
          item = { ...existing, ...event.content };
        } else if (existing.kind === "line") {
          item = { ...existing, ...event.content };
        } else {
          return { type: "board.error", reason: "kind" } as const;
        }

        await txn.put(key, item);

        return { type: "item.updated", item } as const;
      });
    } catch (error) {
      console.error("Unable to update board", error);
      result = { type: "board.error", reason: "storage" } as const;
    }

    if (!result || deletingRooms.has(ctx.storage)) return;

    if (result.type === "board.error") {
      if (event.type === "item.move") {
        await notifyPeers(ctx.room, { type: "presence.drag-cancelled", peer }, peer);
      }

      await ctx.connection.send({ ...result, requestId });
    } else if (requestId) {
      await Promise.allSettled([
        notifyPeers(ctx.room, result, peer),
        ctx.connection.send({ ...result, requestId }),
      ]);
    } else {
      await notifyPeers(ctx.room, result);
    }
  },
});
