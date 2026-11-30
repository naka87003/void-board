import { setSession } from "void/db";
import { defineHandler, type InferProps } from "void/handler";
import { getRoom } from "void/ws/server";
import { findBoard } from "../../db/boards";
import { boardTitleForm, idPattern } from "../../shared/board";

// The board uses browser storage and joins a room after it mounts.
export const ssr = false;

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const boardId = c.req.param("board");
  setSession("first-primary");
  if (!boardId || !(await findBoard(boardId))) {
    c.status(404);
    return { boardId: null };
  }

  return { boardId };
});

export const action = defineHandler.withValidator({ body: boardTitleForm })(async (c, { body }) => {
  const board = c.req.param("board");
  if (!board || !idPattern.test(board)) return c.text("This board link is invalid.", 404);

  const updated = await getRoom("/boards/[board]", { params: { board } }).actions.setTitle(
    body.title,
  );
  if (!updated) return c.text("Board not found.", 404);
});
