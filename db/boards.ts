import { and, db, eq } from "void/db";
import { idPattern } from "../shared/board";
import { boards } from "./schema";

export function activeBoard(id: string) {
  return and(eq(boards.id, id), eq(boards.deletionPending, false));
}

export async function findBoard(id: string) {
  if (!idPattern.test(id)) return;

  return db.select({ title: boards.title }).from(boards).where(activeBoard(id)).get();
}
