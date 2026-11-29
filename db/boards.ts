import { db, eq } from "void/db";
import { idPattern } from "../shared/board";
import { boards } from "./schema";

export function boardRoomName(id: string) {
  return `board=${id}`;
}

export async function findBoard(id: string) {
  if (!idPattern.test(id)) return;
  return db.select({ title: boards.title }).from(boards).where(eq(boards.id, id)).get();
}
