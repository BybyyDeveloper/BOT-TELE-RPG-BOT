import { db, playersTable, transactionsTable, chatsTable } from "@workspace/db";
import { eq, and, gt, desc, sql, ilike } from "drizzle-orm";
import type { Player, InsertPlayer, Chat } from "@workspace/db";
import { CLASSES, calcLevel, EXP_PER_LEVEL } from "./constants.js";
import { logger } from "../lib/logger.js";

export async function getPlayer(telegramId: number): Promise<Player | null> {
  try {
    const result = await db.select().from(playersTable).where(eq(playersTable.telegramId, telegramId)).limit(1);
    return result[0] ?? null;
  } catch { return null; }
}

export async function getPlayerById(id: number): Promise<Player | null> {
  try {
    const result = await db.select().from(playersTable).where(eq(playersTable.id, id)).limit(1);
    return result[0] ?? null;
  } catch { return null; }
}

export async function getPlayerByName(name: string): Promise<Player | null> {
  try {
    const result = await db.select().from(playersTable).where(ilike(playersTable.characterName, name)).limit(1);
    return result[0] ?? null;
  } catch { return null; }
}

export async function createPlayer(data: InsertPlayer): Promise<Player> {
  const result = await db.insert(playersTable).values(data).returning();
  return result[0]!;
}

export async function updatePlayer(telegramId: number, data: Partial<Player>): Promise<Player> {
  const result = await db.update(playersTable).set(data).where(eq(playersTable.telegramId, telegramId)).returning();
  return result[0]!;
}

export async function getAllPlayers(): Promise<Player[]> {
  try { return await db.select().from(playersTable); } catch { return []; }
}

export async function getRichestPlayer(): Promise<Player | null> {
  try {
    const players = await db.select().from(playersTable);
    if (players.length === 0) return null;
    return players.reduce((best, p) => (p.cash + p.bankBalance) > (best.cash + best.bankBalance) ? p : best);
  } catch { return null; }
}

export async function addTransaction(playerId: number, type: string, amount: number, description: string) {
  try {
    await db.insert(transactionsTable).values({ playerId, type, amount, description });
  } catch (err) {
    logger.warn({ err, playerId, type }, "[DB] Failed to add transaction");
  }
}

export async function getPlayerTransactions(playerId: number, limit = 10) {
  try {
    return await db.select().from(transactionsTable).where(eq(transactionsTable.playerId, playerId)).orderBy(desc(transactionsTable.createdAt)).limit(limit);
  } catch { return []; }
}

export async function giveExpAndLevel(telegramId: number, expGain: number): Promise<{ leveled: boolean; newLevel: number }> {
  try {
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
  } catch { return { leveled: false, newLevel: 1 }; }
}

// === CHAT TRACKING ===

export async function upsertChat(msg: { chatId: number; chatType: string; title?: string; username?: string; firstName?: string }): Promise<void> {
  try {
    const existing = await db.select({ id: chatsTable.id }).from(chatsTable).where(eq(chatsTable.chatId, msg.chatId)).limit(1);
    if (existing.length > 0) {
      await db.update(chatsTable).set({ isActive: true, lastSeen: new Date(), title: msg.title ?? null, username: msg.username ?? null, firstName: msg.firstName ?? null }).where(eq(chatsTable.chatId, msg.chatId));
    } else {
      await db.insert(chatsTable).values({ chatId: msg.chatId, chatType: msg.chatType, title: msg.title ?? null, username: msg.username ?? null, firstName: msg.firstName ?? null });
    }
  } catch {}
}

export async function getAllChats(): Promise<Chat[]> {
  try { return await db.select().from(chatsTable).where(eq(chatsTable.isActive, true)); } catch { return []; }
}

export async function markChatInactive(chatId: number): Promise<void> {
  try { await db.update(chatsTable).set({ isActive: false }).where(eq(chatsTable.chatId, chatId)); } catch {}
}

// === OWNER: FREE FROM JAIL ===
export async function freeFromJail(characterName: string): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const updated = await updatePlayer(player.telegramId, { isInJail: false, jailUntil: null });
  logger.info({ characterName, telegramId: player.telegramId }, "[OWNER] Freed player from jail");
  return updated;
}

// === OWNER: RESET ALL COOLDOWNS ===
export async function resetAllCooldowns(characterName: string): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const updated = await updatePlayer(player.telegramId, { lastWork: null, lastRob: null, lastHeist: null, lastDuel: null, lastSkillUsed: null, lastDailyLogin: null });
  logger.info({ characterName, telegramId: player.telegramId }, "[OWNER] Reset all cooldowns for player");
  return updated;
}

// === OWNER: GIVE CASH TO SPECIFIC PLAYER ===
export async function giveCashToPlayer(characterName: string, amount: number): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const updated = await updatePlayer(player.telegramId, { cash: player.cash + amount });
  await addTransaction(player.id, "owner_give_cash", amount, `Owner memberi ${amount.toLocaleString()} Emas`);
  logger.info({ characterName, telegramId: player.telegramId, amount }, "[OWNER] Gave cash to player");
  return updated;
}

// === OWNER: GIVE CASH TO ALL PLAYERS ===
export async function giveCashToAllPlayers(amount: number): Promise<{ count: number; totalGiven: number }> {
  const players = await getAllPlayers();
  let count = 0; let totalGiven = 0;
  for (const player of players) {
    await updatePlayer(player.telegramId, { cash: player.cash + amount });
    await addTransaction(player.id, "owner_give_cash_all", amount, `Owner bagi cash ke semua: ${amount.toLocaleString()} Emas`);
    totalGiven += amount; count++;
  }
  logger.warn({ count, totalGiven, amountEach: amount }, "[OWNER] Gave cash to ALL players");
  return { count, totalGiven };
}

// === OWNER: DELETE PLAYER ===
export async function deletePlayer(characterName: string): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  try {
    await db.delete(transactionsTable).where(eq(transactionsTable.playerId, player.id));
    await db.delete(playersTable).where(eq(playersTable.id, player.id));
    logger.warn({ characterName: player.characterName, telegramId: player.telegramId }, "[OWNER] Player deleted");
    return player;
  } catch (err) {
    logger.error({ err, characterName }, "[OWNER] Failed to delete player");
    return null;
  }
}

// === OWNER: SET CASH ===
export async function setPlayerCash(characterName: string, amount: number): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const diff = amount - player.cash;
  const updated = await updatePlayer(player.telegramId, { cash: amount });
  await addTransaction(player.id, "owner_set_cash", diff, `Owner set cash ke ${amount.toLocaleString()} Emas`);
  logger.warn({ characterName: player.characterName, telegramId: player.telegramId, oldCash: player.cash, newCash: amount }, "[OWNER] Set player cash");
  return updated;
}

// === OWNER: REDUCE CASH ===
export async function reducePlayerCash(characterName: string, amount: number): Promise<Player | null> {
  const player = await getPlayerByName(characterName);
  if (!player) return null;
  const finalCash = Math.max(0, player.cash - amount); // Cannot go below 0
  const actualReduction = player.cash - finalCash;
  const updated = await updatePlayer(player.telegramId, { cash: finalCash });
  await addTransaction(player.id, "owner_reduce_cash", -actualReduction, `Owner kurangi cash ${actualReduction.toLocaleString()} Emas`);
  logger.warn({ characterName: player.characterName, telegramId: player.telegramId, removed: actualReduction, newCash: finalCash }, "[OWNER] Reduced player cash");
  return updated;
}

// === BANK CORRUPTION EVENT ===
export async function flushAllBankToCash(): Promise<{ count: number; totalTransferred: number }> {
  const players = await getAllPlayers();
  let count = 0; let totalTransferred = 0;
  for (const player of players) {
    if (player.bankBalance <= 0) continue;
    const amount = player.bankBalance;
    await updatePlayer(player.telegramId, { cash: player.cash + amount, bankBalance: 0 });
    await addTransaction(player.id, "bank_corruption_flush", amount, "🏛️ Korupsi Bank: Dana bank dikembalikan ke cash");
    totalTransferred += amount; count++;
  }
  logger.warn({ count, totalTransferred }, "[BANK CORRUPTION] All bank flushed to cash");
  return { count, totalTransferred };
}

export async function refundCashToBank(): Promise<{ count: number; totalTransferred: number }> {
  const players = await getAllPlayers();
  let count = 0; let totalTransferred = 0;
  for (const player of players) {
    if (player.cash <= 0) continue;
    const refund = Math.floor(player.cash * 0.5);
    if (refund <= 0) continue;
    await updatePlayer(player.telegramId, { cash: player.cash - refund, bankBalance: player.bankBalance + refund });
    await addTransaction(player.id, "bank_corruption_refund", refund, "🏛️ Korupsi Berakhir: 50% cash dikembalikan ke bank");
    totalTransferred += refund; count++;
  }
  logger.warn({ count, totalTransferred }, "[BANK CORRUPTION] 50% cash refunded to bank");
  return { count, totalTransferred };
}

// === STATS FOR OWNER PANEL ===
export async function getGlobalStats(): Promise<{ totalPlayers: number; totalGold: number; totalTransactions: number }> {
  try {
    const players = await getAllPlayers();
    const totalPlayers = players.length;
    const totalGold = players.reduce((s, p) => s + p.cash + p.bankBalance, 0);
    const txCount = await db.select({ count: sql<number>`count(*)` }).from(transactionsTable);
    const totalTransactions = Number(txCount[0]?.count ?? 0);
    return { totalPlayers, totalGold, totalTransactions };
  } catch { return { totalPlayers: 0, totalGold: 0, totalTransactions: 0 }; }
}
