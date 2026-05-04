import { logger } from "../lib/logger.js";
import type { Player } from "@workspace/db";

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

// In-memory: survives only while bot is running (acceptable per design constraints)
const _store = new Map<number, Set<string>>();

function _getSet(telegramId: number): Set<string> {
  if (!_store.has(telegramId)) _store.set(telegramId, new Set());
  return _store.get(telegramId)!;
}

export function hasAchieved(telegramId: number, id: string): boolean {
  return _getSet(telegramId).has(id);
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

export function checkAchievements(
  telegramId: number,
  player: Player,
  ctx?: AchievementCtx,
): AchievementResult {
  const set = _getSet(telegramId);
  const newAchievements: AchievementDef[] = [];

  for (const ach of ACHIEVEMENTS) {
    if (set.has(ach.id)) continue;
    try {
      if (ach.check(player, ctx)) {
        set.add(ach.id);
        newAchievements.push(ach);
        logger.info({ telegramId, id: ach.id, name: ach.name }, "[ACHIEVEMENT] Unlocked");
      }
    } catch {}
  }

  const totalGold = newAchievements.reduce((s, a) => s + a.goldReward, 0);
  const message = newAchievements.length === 0 ? "" : newAchievements.map(a =>
    `\n🏅 *ACHIEVEMENT UNLOCKED!*\n${a.emoji} *${a.name}*\n_${a.description}_\n💰 Bonus: *+${a.goldReward.toLocaleString()} Emas*${a.title ? ` | 🏷️ Gelar: *${a.title}*` : ""}`
  ).join("\n");

  return { newAchievements, totalGold, message };
}
