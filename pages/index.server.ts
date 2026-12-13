import { getUser, requireAuth } from "void/auth";
import { and, db, desc, eq, setSession } from "void/db";
import { defineHandler, type InferProps } from "void/handler";
import { routeUrl } from "void/routes";
import { getRoom } from "void/ws/server";
import { z } from "zod";
import { boards } from "../db/schema";
import { DEFAULT_BOARD_TITLE, boardTitleForm, idPattern } from "../shared/board";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = getUser();

  if (!user) {
    return { account: null, signInFailed: c.req.query("signin") === "failed" };
  }

  setSession("first-primary");

  const ownedBoards = await db
    .select({ id: boards.id, title: boards.title, deletionPending: boards.deletionPending })
    .from(boards)
    .where(eq(boards.ownerId, user.id))
    .orderBy(desc(boards.createdAt), desc(boards.id));

  return { account: { boards: ownedBoards }, signInFailed: false };
});

export const actions = {
  default: defineHandler.withValidator({ body: boardTitleForm })(async (c, { body }) => {
    const user = requireAuth(c);
    const board = crypto.randomUUID();
    await db.insert(boards).values({
      id: board,
      ownerId: user.id,
      title: body.title || DEFAULT_BOARD_TITLE,
      createdAt: new Date(),
    });

    return c.redirect(routeUrl("/boards/[board]", { params: { board } }), 303);
  }),

  deleteBoard: defineHandler.withValidator({ body: z.object({ id: z.string().regex(idPattern) }) })(
    async (c, { body }) => {
      const user = requireAuth(c);
      const ownedBoard = and(eq(boards.id, body.id), eq(boards.ownerId, user.id));

      const [pending] = await db
        .update(boards)
        .set({ deletionPending: true })
        .where(ownedBoard)
        .returning({ id: boards.id });

      if (!pending) return c.text("Board not found.", 404);

      try {
        await getRoom("/boards/[board]", { params: { board: pending.id } }).actions.deleteBoard();
        await db.delete(boards).where(ownedBoard);
      } catch (error) {
        // Keep the pending row so its owner can retry cleanup.
        console.error("Unable to finish deleting board", error);
      }

      return c.redirect(routeUrl("/"), 303);
    },
  ),
};
