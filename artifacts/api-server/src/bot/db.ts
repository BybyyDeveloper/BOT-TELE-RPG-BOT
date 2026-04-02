import { db, playersTable, transactionsTable, chatsTable } from "@workspace/db";
import { eq, and, gt, desc, sql } from "drizzle-orm";
import type { Player, InsertPlayer, Chat } from "@workspace/db";
import { CLASSES, calcLevel, EXP_PER_LEVEL } from "./constants.js";
import { logger } from "../lib/logger.js";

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

export async function getPlayerByName(name: string): Promise<Player | null> {
  const { ilike } = await import("drizzle-orm");
  const result = await db
    .select()
    .from(playersTable)
    .where(ilike(playersTable.characterName, name))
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

// Returns the single richest player (by cash + bankBalance)
export async function getRichestPlayer(): Promise<Player | null> {
  const players = await db.select().from(playersTable);
  if (players.length === 0) return null;
  return players.reduce((best, p) =>
    (p.cash + p.bankBalance) > (best.cash + best.bankBalance) ? p : best
  );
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

// === OWNER: FREE FROM JAIL ===

export async function freeFromJail(characterName: string): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const updated = await updatePlayer(player.telegramId, {
    isInJail: false,
    jailUntil: null,
  });
  logger.info({ characterName, telegramId: player.telegramId }, "[OWNER] Freed player from jail");
  return updated;
}

// === OWNER: RESET ALL COOLDOWNS ===

export async function resetAllCooldowns(characterName: string): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const updated = await updatePlayer(player.telegramId, {
    lastWork: null,
    lastRob: null,
    lastHeist: null,
    lastDuel: null,
    lastSkillUsed: null,
    lastDailyLogin: null,
  });
  logger.info({ characterName, telegramId: player.telegramId }, "[OWNER] Reset all cooldowns for player");
  return updated;
}

// === OWNER: GIVE CASH TO SPECIFIC PLAYER ===

export async function giveCashToPlayer(characterName: string, amount: number): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const updated = await updatePlayer(player.telegramId, {
    cash: player.cash + amount,
  });
  await addTransaction(player.id, "owner_give_cash", amount, `Owner memberi ${amount.toLocaleString()} Emas`);
  logger.info({ characterName, telegramId: player.telegramId, amount }, "[OWNER] Gave cash to player");
  return updated;
}

// === OWNER: GIVE CASH TO ALL PLAYERS ===

export async function giveCashToAllPlayers(amount: number): Promise<{ count: number; totalGiven: number }> {
  const players = await getAllPlayers();
  let count = 0;
  let totalGiven = 0;

  for (const player of players) {
    await updatePlayer(player.telegramId, { cash: player.cash + amount });
    await addTransaction(player.id, "owner_give_cash_all", amount, `Owner bagi cash ke semua: ${amount.toLocaleString()} Emas`);
    totalGiven += amount;
    count++;
  }

  logger.warn({ count, totalGiven, amountEach: amount }, "[OWNER] Gave cash to ALL players");
  return { count, totalGiven };
}

// === BANK CORRUPTION EVENT ===

export async function flushAllBankToCash(): Promise<{ count: number; totalTransferred: number }> {
  const players = await getAllPlayers();
  let count = 0;
  let totalTransferred = 0;

  for (const player of players) {
    if (player.bankBalance <= 0) continue;
    const amount = player.bankBalance;
    await updatePlayer(player.telegramId, {
      cash: player.cash + amount,
      bankBalance: 0,
    });
    await addTransaction(player.id, "bank_corruption_flush", amount, "🏛️ Korupsi Bank: Dana bank dikembalikan ke cash");
    totalTransferred += amount;
    count++;
    logger.info({ telegramId: player.telegramId, characterName: player.characterName, amount }, "[BANK CORRUPTION] Flushed bank to cash");
  }

  logger.warn({ count, totalTransferred }, "[BANK CORRUPTION] EVENT STARTED: All bank balances flushed to cash");
  return { count, totalTransferred };
}

export async function refundCashToBank(): Promise<{ count: number; totalTransferred: number }> {
  const players = await getAllPlayers();
  let count = 0;
  let totalTransferred = 0;

  for (const player of players) {
    if (player.cash <= 0) continue;
    const refund = Math.floor(player.cash * 0.5);
    if (refund <= 0) continue;
    await updatePlayer(player.telegramId, {
      cash: player.cash - refund,
      bankBalance: player.bankBalance + refund,
    });
    await addTransaction(player.id, "bank_corruption_refund", refund, "🏛️ Korupsi Berakhir: 50% cash dikembalikan ke bank");
    totalTransferred += refund;
    count++;
    logger.info({ telegramId: player.telegramId, characterName: player.characterName, refund }, "[BANK CORRUPTION] Refunded 50% cash back to bank");
  }

  logger.warn({ count, totalTransferred }, "[BANK CORRUPTION] EVENT ENDED: 50% of all cash refunded to bank");
  return { count, totalTransferred };
}
