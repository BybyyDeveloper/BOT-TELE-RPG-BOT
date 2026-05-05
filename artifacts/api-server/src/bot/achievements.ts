import { logger } from "../lib/logger.js";
import type { Player } from "@workspace/db";
import { db, transactionsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

export type AchievementDef = {
  id: string;
  name: string;
  emoji: string;
  description: string;
  check: (player: Player, ctx?: AchievementCtx) => boolean;
  goldReward: number;
  title?: string;
};

export type AchievementCtx = {
  actionType?: "work" | "rob" | "heist" | "gamble" | "duel";
  jackpot?: boolean;
  duelWin?: boolean;
  levelReached?: number;
};

// In-memory cache: playerId (integer) → Set<achievementId>
// This prevents repeated DB queries within the same session
const _cache = new Map<number, Set<string>>();
const _loadedFromDb = new Set<number>();

async function ensureLoaded(playerId: number): Promise<Set<string>> {
  if (_loadedFromDb.has(playerId)) return _cache.get(playerId) ?? new Set();

  try {
    const rows = await db
      .select({ description: transactionsTable.description })
      .from(transactionsTable)
      .where(and(
        eq(transactionsTable.playerId, playerId),
        eq(transactionsTable.type, "achievement_unlock"),
      ));

    const set = new Set(rows.map(r => r.description));
    _cache.set(playerId, set);
    _loadedFromDb.add(playerId);
    return set;
  } catch (err) {
    logger.warn({ err, playerId }, "[ACHIEVEMENT] Failed to load from DB, using memory cache");
    return _cache.get(playerId) ?? new Set();
  }
}

async function markAchievementInDb(playerId: number, achievementId: string): Promise<void> {
  try {
    await db.insert(transactionsTable).values({
      playerId,
      type: "achievement_unlock",
      amount: 0,
      description: achievementId,
    });
  } catch (err) {
    logger.warn({ err, playerId, achievementId }, "[ACHIEVEMENT] Failed to persist to DB");
  }
}

export async function hasAchieved(playerId: number, id: string): Promise<boolean> {
  const set = await ensureLoaded(playerId);
  return set.has(id);
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: "first_work",
    name: "Pekerja Perdana",
    emoji: "💼",
    description: "Bekerja untuk pertama kalinya",
    check: (_, ctx) => ctx?.actionType === "work",
    goldReward: 100,
  },
  {
    id: "rob_10",
    name: "Perampok Pemula",
    emoji: "🦹",
    description: "Berhasil merampok 10 kali",
    check: (p) => p.totalRobSuccess >= 10,
    goldReward: 500,
    title: "Bandit",
  },
  {
    id: "rob_50",
    name: "Perampok Berpengalaman",
    emoji: "🗡️",
    description: "Berhasil merampok 50 kali",
    check: (p) => p.totalRobSuccess >= 50,
    goldReward: 2000,
    title: "Bandit Senior",
  },
  {
    id: "rich_10k",
    name: "Hartawan Kecil",
    emoji: "💰",
    description: "Total kekayaan mencapai 10.000 Emas",
    check: (p) => (p.cash + p.bankBalance) >= 10_000,
    goldReward: 200,
  },
  {
    id: "rich_100k",
    name: "Taipan Kerajaan",
    emoji: "💎",
    description: "Total kekayaan mencapai 100.000 Emas",
    check: (p) => (p.cash + p.bankBalance) >= 100_000,
    goldReward: 5000,
    title: "Taipan",
  },
  {
    id: "level_10",
    name: "Petualang Sejati",
    emoji: "⭐",
    description: "Mencapai Level 10",
    check: (p, ctx) => (ctx?.levelReached ?? p.level) >= 10,
    goldReward: 1000,
    title: "Veteran",
  },
  {
    id: "level_20",
    name: "Pahlawan Kerajaan",
    emoji: "🌟",
    description: "Mencapai Level 20",
    check: (p, ctx) => (ctx?.levelReached ?? p.level) >= 20,
    goldReward: 5000,
    title: "Pahlawan",
  },
  {
    id: "jackpot",
    name: "Raja Jackpot",
    emoji: "🎰",
    description: "Menang jackpot di mesin slot",
    check: (_, ctx) => ctx?.jackpot === true,
    goldReward: 500,
    title: "Penjudi",
  },
  {
    id: "jail_bird",
    name: "Penghuni Tetap",
    emoji: "🔒",
    description: "Masuk penjara 5 kali karena rampok gagal",
    check: (p) => p.totalRobFailed >= 5,
    goldReward: 100,
  },
  {
    id: "first_duel_win",
    name: "Pejuang Pertama",
    emoji: "⚔️",
    description: "Menang duel untuk pertama kalinya",
    check: (_, ctx) => ctx?.duelWin === true,
    goldReward: 300,
    title: "Pejuang",
  },
];

export type AchievementResult = {
  newAchievements: AchievementDef[];
  totalGold: number;
  message: string;
};

export async function checkAchievements(
  player: Player,
  ctx?: AchievementCtx,
): Promise<AchievementResult> {
  const set = await ensureLoaded(player.id);
  const newAchievements: AchievementDef[] = [];

  for (const ach of ACHIEVEMENTS) {
    if (set.has(ach.id)) continue; // Already unlocked — SKIP
    try {
      if (ach.check(player, ctx)) {
        set.add(ach.id); // Update memory cache immediately
        await markAchievementInDb(player.id, ach.id); // Persist to DB
        newAchievements.push(ach);
        logger.info({ playerId: player.id, telegramId: player.telegramId, id: ach.id, name: ach.name }, "[ACHIEVEMENT] Unlocked");
      }
    } catch {}
  }

  const totalGold = newAchievements.reduce((s, a) => s + a.goldReward, 0);
  const message = newAchievements.length === 0 ? "" : newAchievements.map(a =>
    `\n🏅 *ACHIEVEMENT UNLOCKED!*\n${a.emoji} *${a.name}*\n_${a.description}_\n💰 Bonus: *+${a.goldReward.toLocaleString()} Emas*${a.title ? ` | 🏷️ Gelar: *${a.title}*` : ""}`
  ).join("\n");

  return { newAchievements, totalGold, message };
}
