import { db, playersTable, transactionsTable, chatsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import type { Player, InsertPlayer, Chat } from "@workspace/db";
import { CLASSES, calcLevel, EXP_PER_LEVEL } from "./constants.js";

export async function getPlayer(telegramId: number): Promise<Player | null> {
  const result = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.telegramId, telegramId))
    .limit(1);
  return result[0] ?? null;
}

export async function getPlayerById(id: number): Promise<Player | null> {
  const result = await db
    .select()
    .from(playersTable)
    .where(eq(playersTable.id, id))
    .limit(1);
  return result[0] ?? null;
}

export async function createPlayer(data: InsertPlayer): Promise<Player> {
  const result = await db.insert(playersTable).values(data).returning();
  return result[0]!;
}

export async function updatePlayer(telegramId: number, data: Partial<Player>): Promise<Player> {
  const result = await db
    .update(playersTable)
    .set(data)
    .where(eq(playersTable.telegramId, telegramId))
    .returning();
  return result[0]!;
}

export async function getAllPlayers(): Promise<Player[]> {
  return db.select().from(playersTable);
}

export async function addTransaction(
  playerId: number,
  type: string,
  amount: number,
  description: string
) {
  await db.insert(transactionsTable).values({ playerId, type, amount, description });
}

export async function getPlayerTransactions(playerId: number, limit = 10) {
  return db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.playerId, playerId))
    .orderBy(transactionsTable.createdAt)
    .limit(limit);
}

export async function giveExpAndLevel(telegramId: number, expGain: number): Promise<{ leveled: boolean; newLevel: number }> {
  const player = await getPlayer(telegramId);
  if (!player) return { leveled: false, newLevel: 1 };

  const oldLevel = calcLevel(player.exp);
  const newExp = player.exp + expGain;
  const newLevel = calcLevel(newExp);
  const leveled = newLevel > oldLevel;

  const classData = CLASSES[player.characterClass as keyof typeof CLASSES];
  const updates: Partial<Player> = { exp: newExp, level: newLevel };

  if (leveled && classData) {
    updates.maxHp = classData.hp + (newLevel - 1) * 10;
    updates.hp = updates.maxHp;
    updates.attack = classData.attack + (newLevel - 1) * 2;
    updates.defense = classData.defense + (newLevel - 1) * 1;
  }

  await updatePlayer(telegramId, updates);
  return { leveled, newLevel };
}

// === CHAT TRACKING ===

export async function upsertChat(msg: {
  chatId: number;
  chatType: string;
  title?: string;
  username?: string;
  firstName?: string;
}): Promise<void> {
  const existing = await db
    .select({ id: chatsTable.id })
    .from(chatsTable)
    .where(eq(chatsTable.chatId, msg.chatId))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(chatsTable)
      .set({
        isActive: true,
        lastSeen: new Date(),
        title: msg.title ?? null,
        username: msg.username ?? null,
        firstName: msg.firstName ?? null,
      })
      .where(eq(chatsTable.chatId, msg.chatId));
  } else {
    await db.insert(chatsTable).values({
      chatId: msg.chatId,
      chatType: msg.chatType,
      title: msg.title ?? null,
      username: msg.username ?? null,
      firstName: msg.firstName ?? null,
    });
  }
}

export async function getAllChats(): Promise<Chat[]> {
  return db
    .select()
    .from(chatsTable)
    .where(eq(chatsTable.isActive, true));
}

export async function markChatInactive(chatId: number): Promise<void> {
  await db
    .update(chatsTable)
    .set({ isActive: false })
    .where(eq(chatsTable.chatId, chatId));
}
