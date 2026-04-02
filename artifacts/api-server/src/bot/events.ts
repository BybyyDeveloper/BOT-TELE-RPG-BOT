import { getManualEventId } from "./state.js";

export type DailyEvent = {
  id: string;
  name: string;
  emoji: string;
  description: string;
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
};

export const EVENTS: DailyEvent[] = [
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
  {
    id: "bank_corruption",
    name: "Korupsi Bank",
    emoji: "🏛️💸",
    description: "Bank dibekukan! Semua dana bank dikembalikan ke cash. Ketika event berakhir, 50% cash otomatis masuk bank kembali.",
    workMultiplier: 1.3, robBonusChance: 0.1, robBonusLoot: 0.1,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0.1,
    expMultiplier: 1, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: true, bountyHunter: false,
  },
  {
    id: "bounty_hunter",
    name: "Perburuan Hadiah",
    emoji: "🎯",
    description: "Pemain TERKAYA dijadikan target bounty! Tidak bisa deposit ke bank dan selalu bisa dirampok siapa saja dengan loot lebih besar!",
    workMultiplier: 1, robBonusChance: 0.1, robBonusLoot: 0,
    slotMultiplier: 1, duelRewardMultiplier: 1, heistBonusChance: 0,
    expMultiplier: 1.2, noJailOnFail: false, bonusGoldMin: 0, bonusGoldMax: 0,
    bankCorruption: false, bountyHunter: true,
  },
];

export function getEventById(id: string): DailyEvent | undefined {
  return EVENTS.find(e => e.id === id);
}

function getAutoEvent(): DailyEvent {
  const now = new Date();
  const dayOfYear = Math.floor(
    (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86400000
  );
  const period = Math.floor(now.getHours() / 8);
  const seed = dayOfYear * 3 + period;
  // Only use non-special events for auto rotation
  const autoEvents = EVENTS.filter(e => !e.bankCorruption && !e.bountyHunter);
  return autoEvents[seed % autoEvents.length]!;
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
  if (nextPeriodHour >= 24) {
    next.setDate(next.getDate() + 1);
    next.setHours(0, 0, 0, 0);
  }
  return next;
}

export function formatEventTimeLeft(): string {
  const ms = getNextEventTime().getTime() - Date.now();
  const hours = Math.floor(ms / 3600000);
  const mins = Math.floor((ms % 3600000) / 60000);
  return `${hours}j ${mins}m`;
}
