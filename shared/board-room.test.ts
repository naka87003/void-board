import { expect, it, vi } from "vite-plus/test";
import boardRoom from "../routes/boards/[board].ws";
import { BOARD_DELETED_CLOSE_CODE, serverMessage, type Note, type ServerMessage } from "./board";

const id = "00000000-0000-4000-8000-000000000001";
const requestId = "00000000-0000-4000-8000-000000000002";
const senderId = "00000000-0000-4000-8000-000000000003";
const onMessage = boardRoom.onMessage!;

function setupRoom() {
  const sender = { id: senderId, send: vi.fn().mockResolvedValue(undefined), close: vi.fn() };

  const closing = {
    id: "closing",
    send: vi.fn().mockRejectedValue(new Error("Socket closed")),
    close: vi.fn(),
  };

  const peer = { id: "peer", send: vi.fn().mockResolvedValue(undefined), close: vi.fn() };
  const connections = [closing, peer, sender];

  const transaction = {
    delete: vi.fn().mockResolvedValue(true),
    get: vi.fn(),
    list: vi.fn(),
    put: vi.fn(),
  };

  const deleteAll = vi.fn().mockResolvedValue(undefined);

  const context = {
    connection: sender,
    room: {
      getConnections: () => connections,
      async broadcast(message: ServerMessage, excluded: string[] = []) {
        for (const connection of connections) {
          if (!excluded.includes(connection.id)) await connection.send(message);
        }
      },
    },
    storage: {
      deleteAll,
      transaction: (run: (txn: typeof transaction) => unknown) => run(transaction),
    },
  } as unknown as Parameters<typeof onMessage>[0];

  return { context, sender, closing, peer, transaction, deleteAll };
}

it("clears board storage and discards messages from sockets being closed", async () => {
  const { context, sender, closing, peer, transaction, deleteAll } = setupRoom();
  closing.close.mockImplementationOnce(() => {
    throw new Error("Socket already closed");
  });

  await boardRoom.actions!.deleteBoard(context);
  await onMessage(context, { type: "item.remove", id, requestId });

  for (const connection of [sender, closing, peer]) {
    expect(connection.send).toHaveBeenCalledWith({ type: "board.deleted" });
    expect(connection.close).toHaveBeenCalledWith(BOARD_DELETED_CLOSE_CODE, "Board deleted");
  }

  expect(deleteAll).toHaveBeenCalledOnce();
  expect(transaction.delete).not.toHaveBeenCalled();
});

it("acknowledges and announces a deletion even when one peer cannot receive it", async () => {
  const { context, sender, closing, peer, transaction } = setupRoom();
  await onMessage(context, { type: "item.remove", id, requestId });

  const notification = { type: "item.removed", id };
  expect(transaction.delete).toHaveBeenCalledExactlyOnceWith(`item:${id}`);
  expect(closing.send).toHaveBeenCalledExactlyOnceWith(notification);
  expect(peer.send).toHaveBeenCalledExactlyOnceWith(notification);
  expect(sender.send).toHaveBeenCalledExactlyOnceWith({ ...notification, requestId });
});

it("reports a failed move even when a peer cannot receive the drag cancellation", async () => {
  const { context, sender, peer } = setupRoom();
  await onMessage(context, { type: "item.move", id, x: 10, y: 10, requestId });

  expect(peer.send).toHaveBeenCalledExactlyOnceWith({
    type: "presence.drag-cancelled",
    peer: senderId,
  });
  expect(sender.send).toHaveBeenCalledExactlyOnceWith({
    type: "board.error",
    reason: "missing",
    requestId,
  });
});

it("saves new items above existing items and preserves their order on retry and edit", async () => {
  const { context, peer, transaction } = setupRoom();

  const content = { kind: "note", text: "New idea", color: "yellow" } satisfies Pick<
    Note,
    "kind" | "text" | "color"
  >;

  const note = { ...content, id, x: 40, y: 40 };
  transaction.list.mockResolvedValue(
    new Map([
      ["item:legacy", { ...note, id: requestId }],
      ["item:ordered", { ...note, id: senderId, stackOrder: 3 }],
    ]),
  );
  const saved = { ...note, stackOrder: 4 };
  const add = { type: "item.add", item: note, requestId } as const;

  await onMessage(context, add);
  expect(transaction.put).toHaveBeenCalledExactlyOnceWith(`item:${id}`, saved);
  expect(peer.send).toHaveBeenLastCalledWith({ type: "item.updated", item: saved });

  transaction.get.mockResolvedValue(saved);
  await onMessage(context, add);
  expect(transaction.put).toHaveBeenCalledTimes(1);
  expect(peer.send).toHaveBeenLastCalledWith({ type: "item.updated", item: saved });

  const text = "Edited idea";
  await onMessage(context, {
    type: "item.edit",
    id,
    content: { ...content, text },
    baseContent: content,
    requestId,
  });
  expect(transaction.put).toHaveBeenLastCalledWith(`item:${id}`, { ...saved, text });
});

it("saves a resize while preserving arrow style and rejects a stale second resize", async () => {
  const { context, sender, peer, transaction } = setupRoom();
  const base = { x: 40, y: 40, dx: 120, dy: 0 };
  const geometry = { x: 50, y: 100, dx: 110, dy: -60 };

  const line = {
    kind: "line",
    arrow: true,
    style: { width: 4, pattern: "dashed" },
    id,
    ...base,
  } as const;

  const resized = { ...line, ...geometry };
  transaction.get.mockResolvedValueOnce(line).mockResolvedValueOnce(resized);

  await onMessage(context, { type: "item.resize", id, geometry, base, requestId });
  expect(transaction.put).toHaveBeenCalledExactlyOnceWith(`item:${id}`, resized);
  expect(peer.send).toHaveBeenCalledExactlyOnceWith({
    type: "item.updated",
    item: resized,
    movedBy: senderId,
  });

  await onMessage(context, {
    type: "item.resize",
    id,
    geometry: { ...geometry, dy: 60 },
    base,
    requestId,
  });
  expect(transaction.put).toHaveBeenCalledTimes(1);
  expect(sender.send).toHaveBeenLastCalledWith({
    type: "board.error",
    reason: "conflict",
    requestId,
  });
});

it.each([
  ["front", 4],
  ["back", -3],
] as const)("saves and broadcasts an item sent to the %s", async (direction, stackOrder) => {
  const { context, sender, peer, transaction } = setupRoom();
  const note = { id, kind: "note", text: "Idea", color: "yellow", x: 40, y: 40 } satisfies Note;
  const updated = { ...note, stackOrder };
  const message = { type: "item.updated", item: updated } as const;

  const others = [
    { ...note, id: requestId, stackOrder: -2 },
    { ...note, id: senderId, stackOrder: 3 },
  ];

  transaction.get.mockResolvedValueOnce(note).mockResolvedValueOnce(updated);
  transaction.list
    .mockResolvedValueOnce(new Map([note, ...others].map((item) => [`item:${item.id}`, item])))
    .mockResolvedValueOnce(new Map([updated, ...others].map((item) => [`item:${item.id}`, item])));

  await onMessage(context, { type: "item.reorder", id, direction });
  await onMessage(context, { type: "item.reorder", id, direction });

  expect(transaction.put).toHaveBeenCalledExactlyOnceWith(`item:${id}`, updated);
  expect(peer.send).toHaveBeenCalledWith(serverMessage.parse(message));
  expect(sender.send).toHaveBeenCalledWith(message);
});

it("edits the style of an existing arrow without changing its geometry", async () => {
  const { context, peer, transaction } = setupRoom();
  const baseContent = { kind: "line", arrow: true } as const;
  const line = { ...baseContent, id, x: 40, y: 40, dx: 120, dy: 0 };
  const content = { ...baseContent, style: { width: 4, pattern: "dashed" } } as const;
  transaction.get.mockResolvedValueOnce(line);

  await onMessage(context, { type: "item.edit", id, content, baseContent, requestId });

  const edited = { ...line, ...content };
  expect(transaction.put).toHaveBeenCalledExactlyOnceWith(`item:${id}`, edited);
  expect(peer.send).toHaveBeenCalledExactlyOnceWith({ type: "item.updated", item: edited });
});
