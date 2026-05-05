export const CLASSES = {
  warrior: {
    name: "⚔️ Warrior",
    emoji: "⚔️",
    hp: 150,
    attack: 15,
    defense: 10,
    description: "Tangguh dan kuat. Unggul dalam pertempuran jarak dekat.",
    bonusDesc: "Passive: DEF +30% di duel, loot dari kamu -30%",
  },
  mage: {
    name: "🔮 Mage",
    emoji: "🔮",
    hp: 90,
    attack: 25,
    defense: 3,
    description:
      "Serangan sihir dahsyat namun rapuh. Tinggi risiko, tinggi reward.",
    bonusDesc: "Passive: 25% critical kerja (+50% bonus)",
  },
  rogue: {
    name: "🗡️ Rogue",
    emoji: "🗡️",
    hp: 110,
    attack: 18,
    defense: 6,
    description: "Lincah dan licin. Ahli dalam perampokan dan penghindaran.",
    bonusDesc: "Passive: +15% sukses rampok, +10% heist, loot +20%",
  },
  cleric: {
    name: "✨ Cleric",
    emoji: "✨",
    hp: 120,
    attack: 12,
    defense: 8,
    description: "Penyembuh dan pelindung. Bertahan lama dalam pertempuran.",
    bonusDesc: "Passive: HP recover 30% sebelum duel, DEF +15%",
  },
  paladin: {
    name: "🛡️ Paladin",
    emoji: "🛡️",
    hp: 170,
    attack: 13,
    defense: 14,
    description:
      "Ksatria suci dengan HP tertinggi. Regen HP saat kerja, kebal 1 serangan.",
    bonusDesc:
      "Passive: +5 HP regen per kerja, skill: kebal serangan berikutnya",
  },
  alchemist: {
    name: "🧪 Alchemist",
    emoji: "🧪",
    hp: 100,
    attack: 20,
    defense: 5,
    description:
      "Master alkimia dengan bonus acak. Skill gandakan reward berikutnya.",
    bonusDesc:
      "Passive: 20% chance 1.5x bonus di kerja/heist, skill: 2x reward",
  },
};

export const WORK_JOBS = [
  { name: "Menambang", emoji: "⛏️", minPay: 100, maxPay: 300, expGain: 10 },
  { name: "Berdagang", emoji: "🛒", minPay: 150, maxPay: 400, expGain: 12 },
  {
    name: "Berburu Monster",
    emoji: "🐉",
    minPay: 200,
    maxPay: 500,
    expGain: 20,
  },
  { name: "Penjaga", emoji: "🛡️", minPay: 180, maxPay: 350, expGain: 15 },
  {
    name: "Meracik Ramuan",
    emoji: "⚗️",
    minPay: 120,
    maxPay: 450,
    expGain: 18,
  },
  {
    name: "Mengajar Sihir",
    emoji: "📚",
    minPay: 250,
    maxPay: 600,
    expGain: 25,
  },
  { name: "Memancing", emoji: "🎣", minPay: 80, maxPay: 250, expGain: 8 },
  { name: "Pandai Besi", emoji: "🔨", minPay: 150, maxPay: 420, expGain: 14 },
  { name: "Penjelajah", emoji: "🧭", minPay: 180, maxPay: 480, expGain: 19 },
  { name: "Assassin", emoji: "🗡️", minPay: 300, maxPay: 700, expGain: 30 },
  { name: "Bard", emoji: "🎶", minPay: 130, maxPay: 360, expGain: 13 },
  { name: "Gladiator", emoji: "🏟️", minPay: 250, maxPay: 600, expGain: 26 },
  {
    name: "Penambang Kristal",
    emoji: "💎",
    minPay: 220,
    maxPay: 550,
    expGain: 23,
  },
  { name: "Peneliti", emoji: "🔬", minPay: 180, maxPay: 500, expGain: 20 },
  {
    name: "Pilot Kapal Udara",
    emoji: "🛩️",
    minPay: 300,
    maxPay: 750,
    expGain: 32,
  },
];

export const WORK_COOLDOWN_MS = 1 * 60 * 1000;
export const ROB_COOLDOWN_MS = 5 * 60 * 1000;
export const DUEL_COOLDOWN_MS = 3 * 60 * 1000;
export const HEIST_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const JAIL_DURATION_MS = 15 * 60 * 1000;

export const ROB_SUCCESS_CHANCE = 0.45;
export const HEIST_SUCCESS_CHANCE = 0.3;

export const EXP_PER_LEVEL = 100;

export const GOLD_TO_RUPIAH_RATE = 0.001; // 1 juta emas = Rp 1000

export function calcLevel(exp: number): number {
  return Math.floor(exp / EXP_PER_LEVEL) + 1;
}

export function expForNextLevel(exp: number): number {
  const currentLevelExp = (calcLevel(exp) - 1) * EXP_PER_LEVEL;
  return EXP_PER_LEVEL - (exp - currentLevelExp);
}

export function formatCooldown(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  const mins = Math.floor((ms % 3_600_000) / 60_000);
  const secs = Math.floor((ms % 60_000) / 1000);
  if (hours > 0) return `${hours}j ${mins}m`;
  if (mins > 0) return `${mins} menit ${secs} detik`;
  return `${secs} detik`;
}

export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
