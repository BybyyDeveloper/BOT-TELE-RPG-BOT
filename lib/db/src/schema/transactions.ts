import { pgTable, text, integer, timestamp } from "drizzle-orm/pg-core";

export const transactionsTable = pgTable("transactions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  playerId: integer("player_id").notNull(),
  type: text("type").notNull(),
  amount: integer("amount").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type InsertTransaction = Omit<typeof transactionsTable.$inferInsert, "id" | "createdAt">;
export type Transaction = typeof transactionsTable.$inferSelect;
