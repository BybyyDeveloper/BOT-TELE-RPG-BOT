import { getManualEventId } from "./state.js";

export type DailyEvent = {
  id: string;
  name: string;
  emoji: string;
  description: string;
  // Original fields
  workMultiplier: number;
  robBonusChance: number;
  robBonusLoot: number;
  slotMultiplier: number;
  duelRewardMultiplier: number;
  heistBonusChance: number;
  expMultiplier: number;
  noJailOnFail: boolean;
  bonusGoldMin: number;
  bonusGoldMax: number;
  bankCorruption: boolean;
  bountyHunter: boolean;
  // New fields (optional — undefined = no effect)
  rewardMultiplier?: number;     // Multiply ALL rewards (work/heist/rob loot)
  successBonus?: number;         // Add to success rate (+0.1 = +10%)
  crimeMultiplier?: number;      // Multiply crime rewards only (rob/heist loot)
  penaltyMultiplier?: number;    // Multiply fines & jail duration
  cooldownReduction?: number;    // Reduce cooldowns by fraction (0.5 = -50%)
  ghostMode?: boolean;           // Rob: no victim notification
  blackMarket?: boolean;         // Crime loot +30% bonus
  doubleOrNothing?: boolean;     // Work/heist: 50% chance 2x, 50% chance 0
  chaosSwitch?: boolean;         // Manual: swap cash between players
  kingForADay?: boolean;         // Manual: richest player becomes king
  revengeMode?: boolean;         // Robbed players get "revenged" status
};

export const EVENTS: DailyEvent[] = [
  // ===== ORIGINAL EVENTS (auto-rotation) =====
  {
    id: "rush_hour",
    name: "Rush Hour",
    emoji: "💰",
    description: "Semua pekerjaan membayar +60% lebih banyak!",
    workMultiplier: 1.6, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "crime_wave",
    name: "Gelombang Kejahatan",
    emoji: "🦹",
    description: "+25% peluang sukses rampok & heist, loot lebih besar!",
    workMultiplier: 1, robBonusChance: 0.25, robBonusLoot: 0.2,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.25,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "casino_night",
    name: "Malam Kasino",
    emoji: "🎰",
    description: "Semua kemenangan slot DOUBLED! Selamat berjudi!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 2, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "tournament",
    name: "Turnamen Kerajaan",
    emoji: "⚔️",
    description: "Hadiah duel +75% lebih besar! Tunjukkan kekuatanmu!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1.75, heistBonusChance: 0,
    expMultiplier: 1.5, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "gold_rush",
    name: "Demam Emas",
    emoji: "💎",
    description: "Ada peluang mendapat bonus emas saat bekerja (500-1500)!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 500, bonusGoldMax: 1500,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "royal_amnesty",
    name: "Amnesti Kerajaan",
    emoji: "🕊️",
    description: "Tidak ada penjara jika rampok/heist gagal! Aman buat nekat!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: true, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "merchant_blessing",
    name: "Berkah Pedagang",
    emoji: "🎁",
    description: "Semua aktivitas memberi EXP +100%! Level up lebih cepat!",
    workMultiplier: 1.2, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1.2, heistBonusChance: 0,
    expMultiplier: 2, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },
  {
    id: "midnight_heist",
    name: "Heist Tengah Malam",
    emoji: "🌙",
    description: "Heist +30% sukses dan loot lebih besar! Waktu para perampok!",
    workMultiplier: 1, robBonusChance: 0.1, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.3,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
  },

  // ===== NEW AUTO-ROTATION EVENTS =====
  {
    id: "blood_moon",
    name: "Bulan Darah",
    emoji: "🌑",
    description: "Kejahatan menghasilkan +50% loot, tapi hukuman 2x lebih berat! Risiko tinggi!",
    workMultiplier: 1, robBonusChance: 0.15, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.15,
    expMultiplier: 1.2, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    crimeMultiplier: 1.5, penaltyMultiplier: 2.0,
  },
  {
    id: "tax_season",
    name: "Musim Pajak",
    emoji: "📜",
    description: "Pemerintah memungut pajak! Semua reward berkurang -10% sementara.",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 0.9, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    rewardMultiplier: 0.9,
  },
  {
    id: "lucky_day",
    name: "Hari Keberuntungan",
    emoji: "🍀",
    description: "Semua reward +20% dan peluang sukses +10%! Hari mu hari ini!",
    workMultiplier: 1.2, robBonusChance: 0.1, robBonusLoot: 0.1,
    slotMultiplier: 1.2, duelRewardMultiplier: 1.2, heistBonusChance: 0.1,
    expMultiplier: 1.2, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    rewardMultiplier: 1.2, successBonus: 0.1,
  },
  {
    id: "time_freeze",
    name: "Pembekuan Waktu",
    emoji: "⏸️",
    description: "Semua cooldown dipotong 50%! Bekerja dan merampok 2x lebih sering!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    cooldownReduction: 0.5,
  },
  {
    id: "black_market",
    name: "Pasar Gelap",
    emoji: "🕵️",
    description: "Loot kejahatan +30% bonus! Perampok dan pencuri berpesta!",
    workMultiplier: 1, robBonusChance: 0.1, robBonusLoot: 0.3,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.1,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    blackMarket: true,
  },
  {
    id: "double_or_nothing",
    name: "Double or Nothing",
    emoji: "🎲",
    description: "Kerja & heist: 50% chance dapat 2x reward, 50% dapat 0! High risk!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    doubleOrNothing: true,
  },

  // ===== SPECIAL EVENTS (manual-only — tidak masuk auto-rotation) =====
  {
    id: "bank_corruption",
    name: "Korupsi Bank",
    emoji: "🏛️",
    description: "Bank dibekukan! Dana bank → cash. Saat berakhir, 50% cash masuk bank.",
    workMultiplier: 1.3, robBonusChance: 0.1, robBonusLoot: 0.1,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.1,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: true, bountyHunter: false,
  },
  {
    id: "bounty_hunter",
    name: "Perburuan Hadiah",
    emoji: "🎯",
    description: "Pemain TERKAYA dijadikan target bounty! Tidak bisa deposit, selalu bisa dirampok!",
    workMultiplier: 1, robBonusChance: 0.1, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1.2, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: true,
  },
  {
    id: "chaos_switch",
    name: "Chaos Switch",
    emoji: "🌀",
    description: "Cash semua pemain diacak dan ditukar secara random antar pemain!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    chaosSwitch: true,
  },
  {
    id: "king_for_a_day",
    name: "Raja Sehari",
    emoji: "👑",
    description: "Pemain terkaya menjadi Raja! Mendapat buff +30% reward & +10% sukses.",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1.3, heistBonusChance: 0,
    expMultiplier: 1.2, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    kingForADay: true,
  },
  {
    id: "ghost_mode",
    name: "Mode Hantu",
    emoji: "👻",
    description: "Korban tidak mendapat notifikasi saat dirampok! Rampok senyap total!",
    workMultiplier: 1, robBonusChance: 0.15, robBonusLoot: 0.1,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.1,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    ghostMode: true,
  },
  {
    id: "revenge_mode",
    name: "Mode Balas Dendam",
    emoji: "🔥",
    description: "Pemain yang dirampok mendapat status Balas Dendam (+20% reward 30 menit)!",
    workMultiplier: 1, robBonusChance: 0, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1.3, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: false,
    revengeMode: true,
  },
];

export function getEventById(id: string): DailyEvent | undefined {
  return EVENTS.find(e => e.id === id);
}

// Events that rotate automatically (no special mechanics that need owner triggers)
const AUTO_EVENTS = EVENTS.filter(e =>
  !e.bankCorruption &&
  !e.bountyHunter &&
  !e.chaosSwitch &&
  !e.kingForADay &&
  !e.ghostMode &&
  !e.revengeMode
);

function getAutoEvent(): DailyEvent {
  const now = new Date();
  const dayOfYear = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000);
  const period = Math.floor(now.getHours() / 8);
  const seed = dayOfYear * 3 + period;
  return AUTO_EVENTS[seed % AUTO_EVENTS.length]!;
}

export function getCurrentEvent(): DailyEvent {
  const manualId = getManualEventId();
  if (manualId) {
    const manual = getEventById(manualId);
    if (manual) return manual;
  }
  return getAutoEvent();
}

export function getNextEventTime(): Date {
  const now = new Date();
  const currentPeriod = Math.floor(now.getHours() / 8);
  const nextPeriodHour = (currentPeriod + 1) * 8;
  const next = new Date(now);
  next.setHours(nextPeriodHour, 0, 0, 0);
  if (nextPeriodHour >= 24) { next.setDate(next.getDate() + 1); next.setHours(0, 0, 0, 0); }
  return next;
}

export function formatEventTimeLeft(): string {
  const ms = getNextEventTime().getTime() - Date.now();
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  return `${hours}j ${mins}m`;
}

// Returns the effective cooldown after applying time_freeze event reduction
export function getEffectiveCooldown(baseMs: number): number {
  const event = getCurrentEvent();
  if (event.cooldownReduction && event.cooldownReduction > 0) {
    return Math.floor(baseMs * (1 - event.cooldownReduction));
  }
  return baseMs;
}
