import { pgTable, integer, bigint, text, timestamp, boolean } from "drizzle-orm/pg-core";

export const chatsTable = pgTable("chats", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  chatId: bigint("chat_id", { mode: "number" }).notNull().unique(),
  chatType: text("chat_type").notNull(),
  title: text("title"),
  username: text("username"),
  firstName: text("first_name"),
  isActive: boolean("is_active").notNull().default(true),
  firstSeen: timestamp("first_seen").notNull().defaultNow(),
  lastSeen: timestamp("last_seen").notNull().defaultNow(),
});

export type Chat = typeof chatsTable.$inferSelect;
