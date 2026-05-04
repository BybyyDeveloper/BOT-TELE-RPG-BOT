import { randomInt } from "./constants.js";
import { addStatus } from "./player-status.js";
import { logger } from "../lib/logger.js";

export type MiniEventResult = {
  triggered: boolean;
  goldDelta: number;
  message: string;
};

type MiniEventCtx = "work" | "rob" | "heist";

type MiniEventDef = {
  id: string;
  weight: number;
  contexts: MiniEventCtx[];
  apply: (telegramId: number, playerName: string) => MiniEventResult;
};

const MINI_EVENTS: MiniEventDef[] = [
  {
    id: "treasure_found",
    weight: 3,
    contexts: ["work", "heist"],
    apply: () => {
      const gold = randomInt(150, 800);
      return { triggered: true, goldDelta: gold, message: `💰 *[KEJADIAN ACAK]* Kamu menemukan kantong emas tersembunyi! *+${gold.toLocaleString()} Emas*` };
    },
  },
  {
    id: "lucky_coin",
    weight: 2,
    contexts: ["work"],
    apply: () => {
      const gold = randomInt(50, 300);
      return { triggered: true, goldDelta: gold, message: `🪙 *[KEJADIAN ACAK]* Kamu menemukan koin keberuntungan! *+${gold.toLocaleString()} Emas*` };
    },
  },
  {
    id: "trap",
    weight: 2,
    contexts: ["work", "rob", "heist"],
    apply: () => {
      const loss = randomInt(50, 250);
      return { triggered: true, goldDelta: -loss, message: `🪤 *[KEJADIAN ACAK]* Kamu terkena jebakan! Kehilangan *${loss.toLocaleString()} Emas*` };
    },
  },
  {
    id: "mystery_merchant",
    weight: 2,
    contexts: ["work", "rob", "heist"],
    apply: (tid, name) => {
      addStatus(tid, "blessed", 30 * 60_000);
      return { triggered: true, goldDelta: 0, message: `🧙 *[KEJADIAN ACAK]* Pedagang Misterius memberkati *${name}*!\n✨ Status *Diberkahi* aktif 30 menit (+10% reward semua aksi)` };
    },
  },
  {
    id: "dark_omen",
    weight: 1,
    contexts: ["work", "rob", "heist"],
    apply: (tid, name) => {
      addStatus(tid, "cursed", 20 * 60_000);
      return { triggered: true, goldDelta: 0, message: `☠️ *[KEJADIAN ACAK]* Pertanda buruk menyelimuti *${name}*!\n💀 Status *Terkutuk* aktif 20 menit (-10% reward, -10% sukses)` };
    },
  },
  {
    id: "lucky_wizard",
    weight: 2,
    contexts: ["work", "heist"],
    apply: (tid, name) => {
      addStatus(tid, "lucky", 15 * 60_000);
      return { triggered: true, goldDelta: 0, message: `🧙‍♂️ *[KEJADIAN ACAK]* Penyihir tua memberikan keberuntungan kepada *${name}*!\n🍀 Status *Hoki* aktif 15 menit (+15% reward & sukses)` };
    },
  },
  {
    id: "bandit_share",
    weight: 2,
    contexts: ["rob", "heist"],
    apply: () => {
      const gold = randomInt(100, 500);
      return { triggered: true, goldDelta: gold, message: `🤝 *[KEJADIAN ACAK]* Sesama perampok berbagi hasil curian! *+${gold.toLocaleString()} Emas*` };
    },
  },
  {
    id: "secret_stash",
    weight: 2,
    contexts: ["heist"],
    apply: () => {
      const gold = randomInt(300, 1200);
      return { triggered: true, goldDelta: gold, message: `🗺️ *[KEJADIAN ACAK]* Kamu menemukan brankas rahasia tersembunyi! *+${gold.toLocaleString()} Emas*` };
    },
  },
];

export function rollMiniEvent(
  telegramId: number,
  playerName: string,
  context: MiniEventCtx,
  playerCash: number,
  chance = 0.08,
): MiniEventResult {
  if (Math.random() > chance) return { triggered: false, goldDelta: 0, message: "" };

  const pool = MINI_EVENTS.filter(e => e.contexts.includes(context));
  if (pool.length === 0) return { triggered: false, goldDelta: 0, message: "" };

  const totalWeight = pool.reduce((s, e) => s + e.weight, 0);
  let rand = Math.random() * totalWeight;
  let chosen = pool[pool.length - 1]!;
  for (const ev of pool) {
    rand -= ev.weight;
    if (rand <= 0) { chosen = ev; break; }
  }

  const result = chosen.apply(telegramId, playerName);
  // Clamp losses to available cash
  if (result.goldDelta < 0) result.goldDelta = Math.max(result.goldDelta, -playerCash);

  logger.info({ telegramId, miniEventId: chosen.id, context, goldDelta: result.goldDelta }, "[MINI EVENT] Triggered");
  return result;
}
