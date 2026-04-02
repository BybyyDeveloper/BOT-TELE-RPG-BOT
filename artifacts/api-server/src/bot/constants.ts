export const CLASSES = {
  warrior: {
    name: "⚔️ Warrior",
    emoji: "⚔️",
    hp: 150,
    attack: 15,
    defense: 10,
    description: "Tangguh dan kuat. Unggul dalam pertempuran jarak dekat.",
  },
  mage: {
    name: "🔮 Mage",
    emoji: "🔮",
    hp: 90,
    attack: 25,
    defense: 3,
    description: "Serangan sihir dahsyat namun rapuh. Tinggi risiko, tinggi reward.",
  },
  rogue: {
    name: "🗡️ Rogue",
    emoji: "🗡️",
    hp: 110,
    attack: 18,
    defense: 6,
    description: "Lincah dan licin. Ahli dalam perampokan dan penghindaran.",
  },
  cleric: {
    name: "✨ Cleric",
    emoji: "✨",
    hp: 120,
    attack: 12,
    defense: 8,
    description: "Penyembuh dan pelindung. Bertahan lama dalam pertempuran.",
  },
};

export const WORK_JOBS = [
  { name: "Menambang", emoji: "⛏️", minPay: 100, maxPay: 300, expGain: 10 },
  { name: "Berdagang", emoji: "🛒", minPay: 150, maxPay: 400, expGain: 12 },
  { name: "Berburu Monster", emoji: "🐉", minPay: 200, maxPay: 500, expGain: 20 },
  { name: "Penjaga", emoji: "🛡️", minPay: 180, maxPay: 350, expGain: 15 },
  { name: "Meracik Ramuan", emoji: "⚗️", minPay: 120, maxPay: 450, expGain: 18 },
  { name: "Mengajar Sihir", emoji: "📚", minPay: 250, maxPay: 600, expGain: 25 },

  { name: "Memancing", emoji: "🎣", minPay: 80, maxPay: 250, expGain: 8 },
  { name: "Pandai Besi", emoji: "🔨", minPay: 150, maxPay: 420, expGain: 14 },
  { name: "Penjelajah", emoji: "🧭", minPay: 180, maxPay: 480, expGain: 19 },
  { name: "Assassin", emoji: "🗡️", minPay: 300, maxPay: 700, expGain: 30 },
  { name: "Bard", emoji: "🎶", minPay: 130, maxPay: 360, expGain: 13 },
  { name: "Gladiator", emoji: "🏟️", minPay: 250, maxPay: 600, expGain: 26 },
  { name: "Penambang Kristal", emoji: "💎", minPay: 220, maxPay: 550, expGain: 23 },
  { name: "Peneliti", emoji: "🔬", minPay: 180, maxPay: 500, expGain: 20 },
  { name: "Pilot Kapal Udara", emoji: "🛩️", minPay: 300, maxPay: 750, expGain: 32 },
];

export const WORK_COOLDOWN_MS = 1 * 60 * 1000;
export const ROB_COOLDOWN_MS = 5 * 60 * 1000;
export const DUEL_COOLDOWN_MS = 3 * 60 * 1000;
export const HEIST_COOLDOWN_MS = 2 * 60 * 60 * 1000;
export const JAIL_DURATION_MS = 15 * 60 * 1000;

export const ROB_SUCCESS_CHANCE = 0.45;
export const HEIST_SUCCESS_CHANCE = 0.3;

export const EXP_PER_LEVEL = 100;

export function calcLevel(exp: number): number {
  return Math.floor(exp / EXP_PER_LEVEL) + 1;
}

export function expForNextLevel(exp: number): number {
  const currentLevelExp = (calcLevel(exp) - 1) * EXP_PER_LEVEL;
  return EXP_PER_LEVEL - (exp - currentLevelExp);
}

export function formatCooldown(ms: number): string {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  if (mins > 0) return `${mins} menit ${secs} detik`;
  return `${secs} detik`;
}

export function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
