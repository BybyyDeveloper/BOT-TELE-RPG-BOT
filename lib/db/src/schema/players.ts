import { pgTable, text, integer, bigint, timestamp, boolean } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const playersTable = pgTable("players", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  telegramId: bigint("telegram_id", { mode: "number" }).notNull().unique(),
  username: text("username").notNull(),
  characterName: text("character_name").notNull(),
  characterClass: text("character_class").notNull(),
  level: integer("level").notNull().default(1),
  exp: integer("exp").notNull().default(0),
  hp: integer("hp").notNull().default(100),
  maxHp: integer("max_hp").notNull().default(100),
  attack: integer("attack").notNull().default(10),
  defense: integer("defense").notNull().default(5),
  cash: integer("cash").notNull().default(500),
  bankBalance: integer("bank_balance").notNull().default(0),
  isInJail: boolean("is_in_jail").notNull().default(false),
  jailUntil: timestamp("jail_until"),
  lastWork: timestamp("last_work"),
  lastRob: timestamp("last_rob"),
  lastHeist: timestamp("last_heist"),
  lastDuel: timestamp("last_duel"),
  totalRobSuccess: integer("total_rob_success").notNull().default(0),
  totalRobFailed: integer("total_rob_failed").notNull().default(0),
  // Skill system
  lastSkillUsed: timestamp("last_skill_used"),
  activeBuffType: text("active_buff_type"),
  // Daily login
  loginStreak: integer("login_streak").notNull().default(0),
  lastDailyLogin: timestamp("last_daily_login"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type InsertPlayer = Omit<typeof playersTable.$inferInsert, "id" | "createdAt">;
export type Player = typeof playersTable.$inferSelect;

export const insertPlayerSchema = z.object({
  telegramId: z.number(),
  username: z.string(),
  characterName: z.string(),
  characterClass: z.string(),
});
