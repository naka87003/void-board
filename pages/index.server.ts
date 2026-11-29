import { getUser, requireAuth } from "void/auth";
import { db, desc, eq } from "void/db";
import { env } from "void/env";
import { defineHandler, type InferProps } from "void/handler";
import { routeUrl } from "void/routes";
import { boards } from "../db/schema";
import { DEFAULT_BOARD_TITLE, boardTitleForm } from "../shared/board";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const user = getUser();
  if (!user) {
    return { account: null, signInFailed: c.req.query("signin") === "failed" };
  }

  const ownedBoards = await db
    .select({ id: boards.id, title: boards.title })
    .from(boards)
    .where(eq(boards.ownerId, user.id))
    .orderBy(desc(boards.createdAt), desc(boards.id));

  return {
    account: { boards: ownedBoards, canCleanLegacyBoards: Boolean(env.LEGACY_CLEANUP_API_TOKEN) },
    signInFailed: false,
  };
});

export const action = defineHandler.withValidator({ body: boardTitleForm })(async (c, { body }) => {
  const user = requireAuth(c);
  const board = crypto.randomUUID();
  await db.insert(boards).values({
    id: board,
    ownerId: user.id,
    title: body.title || DEFAULT_BOARD_TITLE,
    createdAt: new Date(),
  });
  return c.redirect(routeUrl("/boards/[board]", { params: { board } }), 303);
});
