import { userTable } from "@auth-schema";
import { index, integer, sqliteTable, text } from "void/schema-d1";

export const boards = sqliteTable(
  "boards",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => userTable.id),
    title: text("title").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    deletionPending: integer("deletion_pending", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [index("boards_owner_created_idx").on(table.ownerId, table.createdAt)],
);
