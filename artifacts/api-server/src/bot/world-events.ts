import TelegramBot from "node-telegram-bot-api";
import { getAllPlayers, updatePlayer, addTransaction, getAllChats } from "./db.js";
import { logger } from "../lib/logger.js";
import { randomInt } from "./constants.js";

// ===========================
// WORLD BOSS
// ===========================

type BossContrib = { telegramId: number; characterName: string; damage: number };

type WorldBossState = {
  name: string;
  emoji: string;
  maxHp: number;
  currentHp: number;
  rewardPool: number;
  contributions: Map<number, BossContrib>;
  endsAt: number;
  timerId: ReturnType<typeof setTimeout>;
};

let activeBoss: WorldBossState | null = null;

const BOSS_TEMPLATES = [
  { name: "Naga Raja Gelap", emoji: "🐉", hpMult: 1.0, rewardMult: 1.0 },
  { name: "Golem Besi Raksasa", emoji: "⚙️", hpMult: 0.8, rewardMult: 0.8 },
  { name: "Lich Abadi", emoji: "💀", hpMult: 1.2, rewardMult: 1.2 },
  { name: "Hydra Laut Dalam", emoji: "🌊", hpMult: 0.9, rewardMult: 1.1 },
  { name: "Iblis Api Purba", emoji: "🔥", hpMult: 1.1, rewardMult: 1.3 },
];

export function getActiveBoss(): WorldBossState | null { return activeBoss; }
export function isBossAlive(): boolean { return activeBoss !== null && activeBoss.currentHp > 0; }

function formatHpBar(current: number, max: number): string {
  const pct = current / max;
  const filled = Math.round(pct * 10);
  const bar = "█".repeat(filled) + "░".repeat(10 - filled);
  return `\`[${bar}]\` ${Math.round(pct * 100)}%`;
}

export async function spawnWorldBoss(bot: TelegramBot, durationMinutes = 30): Promise<void> {
  if (activeBoss) {
    logger.warn("[WORLD BOSS] Boss already active, ignoring spawn");
    return;
  }

  const players = await getAllPlayers();
  const pCount = Math.max(1, players.length);
  const template = BOSS_TEMPLATES[Math.floor(Math.random() * BOSS_TEMPLATES.length)]!;
  const maxHp = Math.floor(pCount * 800 * template.hpMult);
  const rewardPool = Math.floor(maxHp * 2 * template.rewardMult);
  const durationMs = durationMinutes * 60_000;

  const timerId = setTimeout(() => { endWorldBoss(bot, true).catch(() => {}); }, durationMs);

  activeBoss = {
    name: template.name,
    emoji: template.emoji,
    maxHp,
    currentHp: maxHp,
    rewardPool,
    contributions: new Map(),
    endsAt: Date.now() + durationMs,
    timerId,
  };

  logger.warn({ name: template.name, maxHp, rewardPool, durationMinutes }, "[WORLD BOSS] Spawned");

  const chats = await getAllChats();
  const msg = [
    `🌍 *WORLD EVENT: BOSS MUNCUL!*`,
    ``,
    `${template.emoji} *${template.name}* telah muncul mengancam kerajaan!`,
    ``,
    `❤️ HP: *${maxHp.toLocaleString()}*`,
    formatHpBar(maxHp, maxHp),
    `💰 Total Reward Pool: *${rewardPool.toLocaleString()} Emas*`,
    `⏰ Waktu tersisa: *${durationMinutes} menit*`,
    ``,
    `⚔️ Serang dengan \`/serangboss\``,
    `📊 Info boss dengan \`/infoboss\``,
    `🏆 Reward dibagi sesuai kontribusi damage!`,
  ].join("\n");

  for (const chat of chats) {
    try { await bot.sendMessage(chat.chatId, msg, { parse_mode: "Markdown" }); await delay(150); } catch {}
  }
}

export async function attackBoss(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  player: { telegramId: number; characterName: string; attack: number; level: number },
): Promise<void> {
  const chatId = msg.chat.id;

  if (!activeBoss || activeBoss.currentHp <= 0) {
    await bot.sendMessage(chatId, `❌ Tidak ada World Boss yang aktif!\n\n💡 Tunggu owner mengaktifkan boss dengan \`/worldboss [menit]\``, { parse_mode: "Markdown" });
    return;
  }

  const baseDamage = Math.floor(player.attack * randomInt(3, 8) + player.level * 10);
  const crit = Math.random() < 0.15;
  const damage = crit ? Math.floor(baseDamage * 2) : baseDamage;

  activeBoss.currentHp = Math.max(0, activeBoss.currentHp - damage);

  const existing = activeBoss.contributions.get(player.telegramId);
  if (existing) existing.damage += damage;
  else activeBoss.contributions.set(player.telegramId, { telegramId: player.telegramId, characterName: player.characterName, damage });

  const totalContrib = activeBoss.contributions.get(player.telegramId)!.damage;
  const timeLeftMin = Math.max(0, Math.floor((activeBoss.endsAt - Date.now()) / 60_000));
  const bossAlive = activeBoss.currentHp > 0;

  const text = [
    `⚔️ *${player.characterName}* menyerang *${activeBoss.name}* ${activeBoss.emoji}!`,
    ``,
    `💥 Damage: *${damage.toLocaleString()}*${crit ? " *(CRITICAL!* 🔥*)*" : ""}`,
    ``,
    `❤️ HP Boss: *${activeBoss.currentHp.toLocaleString()}/${activeBoss.maxHp.toLocaleString()}*`,
    formatHpBar(activeBoss.currentHp, activeBoss.maxHp),
    ``,
    `📊 Kontribusimu: *${totalContrib.toLocaleString()} damage*`,
    bossAlive ? `⏰ Sisa waktu: *${timeLeftMin} menit*` : "",
  ].filter(l => l !== "").join("\n");

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });

  if (!bossAlive) {
    clearTimeout(activeBoss.timerId);
    await endWorldBoss(bot, false);
  }
}

export async function getBossInfo(bot: TelegramBot, msg: TelegramBot.Message): Promise<void> {
  const chatId = msg.chat.id;

  if (!activeBoss) {
    await bot.sendMessage(chatId, `❌ Tidak ada World Boss yang aktif saat ini.\n\n💡 \`/worldboss [menit]\` untuk mengaktifkan (owner only)`, { parse_mode: "Markdown" });
    return;
  }

  const timeLeftMin = Math.max(0, Math.floor((activeBoss.endsAt - Date.now()) / 60_000));
  const top = Array.from(activeBoss.contributions.values()).sort((a, b) => b.damage - a.damage).slice(0, 5);
  const labels = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];
  const topText = top.length > 0
    ? top.map((c, i) => `${labels[i]} *${c.characterName}*: ${c.damage.toLocaleString()} dmg`).join("\n")
    : "_Belum ada yang menyerang!_";

  const text = [
    `${activeBoss.emoji} *WORLD BOSS: ${activeBoss.name}*`,
    ``,
    `❤️ HP: *${activeBoss.currentHp.toLocaleString()}/${activeBoss.maxHp.toLocaleString()}*`,
    formatHpBar(activeBoss.currentHp, activeBoss.maxHp),
    `💰 Reward Pool: *${activeBoss.rewardPool.toLocaleString()} Emas*`,
    `⏰ Sisa waktu: *${timeLeftMin} menit*`,
    `👥 Penyerang: *${activeBoss.contributions.size}*`,
    ``,
    `🏆 *Top Penyerang:*`,
    topText,
    ``,
    `⚔️ Serang dengan \`/serangboss\``,
  ].join("\n");

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

async function endWorldBoss(bot: TelegramBot, timeout: boolean): Promise<void> {
  const boss = activeBoss;
  if (!boss) return;
  activeBoss = null;

  logger.warn({ timeout, contributors: boss.contributions.size, bossName: boss.name }, "[WORLD BOSS] Ended");

  const chats = await getAllChats();

  if (boss.contributions.size === 0) {
    const msg = `⏰ *World Boss ${boss.name} ${boss.emoji} kabur!*\n\nTidak ada yang berani menyerang...\n_Boss hilang tanpa ada reward yang dibagikan._`;
    for (const chat of chats) {
      try { await bot.sendMessage(chat.chatId, msg, { parse_mode: "Markdown" }); await delay(150); } catch {}
    }
    return;
  }

  const killed = !timeout;
  const totalDamage = Array.from(boss.contributions.values()).reduce((s, c) => s + c.damage, 0);
  const sorted = Array.from(boss.contributions.values()).sort((a, b) => b.damage - a.damage);

  const rewardLines: string[] = [];
  const labels = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣"];

  for (const contrib of sorted) {
    const share = contrib.damage / totalDamage;
    const reward = Math.floor(boss.rewardPool * share);
    if (reward <= 0) continue;

    try {
      const all = await getAllPlayers();
      const p = all.find(x => x.telegramId === contrib.telegramId);
      if (p) {
        await updatePlayer(contrib.telegramId, { cash: p.cash + reward });
        await addTransaction(p.id, "world_boss_reward", reward, `World Boss ${boss.name}: ${Math.round(share * 100)}% kontribusi`);
      }
    } catch (err) {
      logger.error({ err, telegramId: contrib.telegramId }, "[WORLD BOSS] Error distributing reward");
    }
  }

  sorted.slice(0, 5).forEach((c, i) => {
    const share = c.damage / totalDamage;
    const reward = Math.floor(boss.rewardPool * share);
    rewardLines.push(`${labels[i] ?? "•"} *${c.characterName}*: ${c.damage.toLocaleString()} dmg → +${reward.toLocaleString()} Emas`);
  });

  const announcement = [
    killed ? `🎉 *WORLD BOSS DIKALAHKAN!*` : `⏰ *World Boss Waktu Habis!*`,
    ``,
    `${boss.emoji} *${boss.name}* ${killed ? "telah berhasil dikalahkan!" : "kabur setelah waktu habis!"}`,
    ``,
    `💰 Total Reward: *${boss.rewardPool.toLocaleString()} Emas*`,
    `👥 Kontributor: *${boss.contributions.size} pemain*`,
    `💥 Total Damage: *${totalDamage.toLocaleString()}*`,
    ``,
    `🏆 *Top Penyerang & Reward:*`,
    ...rewardLines,
    sorted.length > 5 ? `_...dan ${sorted.length - 5} pemain lainnya_` : "",
    ``,
    `_Reward sudah masuk cash masing-masing!_`,
  ].filter(l => l !== "").join("\n");

  for (const chat of chats) {
    try { await bot.sendMessage(chat.chatId, announcement, { parse_mode: "Markdown" }); await delay(150); } catch {}
  }
}

// ===========================
// DISASTER EVENT
// ===========================

export async function triggerDisaster(bot: TelegramBot): Promise<void> {
  logger.warn("[WORLD EVENT] Disaster triggered");
  const players = await getAllPlayers();
  const lossPercent = randomInt(5, 15) / 100;
  let totalLost = 0;
  let affected = 0;

  for (const p of players) {
    if (p.cash <= 100) continue;
    const loss = Math.floor(p.cash * lossPercent);
    if (loss <= 0) continue;
    await updatePlayer(p.telegramId, { cash: p.cash - loss });
    await addTransaction(p.id, "disaster_loss", -loss, `🌋 Bencana Alam: -${Math.round(lossPercent * 100)}% cash`);
    totalLost += loss;
    affected++;
  }

  const chats = await getAllChats();
  const msg = [
    `🌋 *BENCANA ALAM MELANDA KERAJAAN!*`,
    ``,
    `Gempa bumi dan kebakaran besar menghancurkan kota!`,
    ``,
    `💸 Semua pemain kehilangan *${Math.round(lossPercent * 100)}% cash*!`,
    `😔 Pemain terdampak: *${affected}*`,
    `💰 Total emas hilang: *${totalLost.toLocaleString()} Emas*`,
    ``,
    `_Bangkit kembali dan raih kejayaan!_ 💪`,
  ].join("\n");

  for (const chat of chats) {
    try { await bot.sendMessage(chat.chatId, msg, { parse_mode: "Markdown" }); await delay(150); } catch {}
  }

  logger.warn({ affected, totalLost, lossPercent }, "[WORLD EVENT] Disaster completed");
}

// ===========================
// TREASURE RAIN
// ===========================

let _rainTimer: ReturnType<typeof setInterval> | null = null;
let _rainEndsAt = 0;
let _rainRounds = 0;

export function isTreasureRainActive(): boolean { return _rainTimer !== null; }

export async function startTreasureRain(bot: TelegramBot, durationMinutes = 10): Promise<void> {
  if (_rainTimer) {
    logger.warn("[WORLD EVENT] Treasure rain already active");
    return;
  }

  _rainRounds = 0;
  _rainEndsAt = Date.now() + durationMinutes * 60_000;
  logger.warn({ durationMinutes }, "[WORLD EVENT] Treasure rain started");

  const chats = await getAllChats();
  const ann = [
    `🎁 *WORLD EVENT: HUJAN HARTA!*`,
    ``,
    `Langit menurunkan emas untuk semua pemain!`,
    ``,
    `💰 Setiap pemain mendapat bonus kecil setiap 2 menit`,
    `⏰ Berlangsung: *${durationMinutes} menit*`,
    ``,
    `_Aktif bermain untuk menikmatinya!_`,
  ].join("\n");

  for (const chat of chats) {
    try { await bot.sendMessage(chat.chatId, ann, { parse_mode: "Markdown" }); await delay(150); } catch {}
  }

  _rainTimer = setInterval(async () => {
    if (Date.now() >= _rainEndsAt) {
      await stopTreasureRain(bot);
      return;
    }
    _rainRounds++;
    try {
      const players = await getAllPlayers();
      let total = 0;
      for (const p of players) {
        const gold = randomInt(50, 200);
        await updatePlayer(p.telegramId, { cash: p.cash + gold });
        await addTransaction(p.id, "treasure_rain", gold, `🎁 Hujan Harta putaran ${_rainRounds}`);
        total += gold;
      }
      logger.info({ round: _rainRounds, total, players: players.length }, "[WORLD EVENT] Treasure rain round");
    } catch (err) {
      logger.error({ err }, "[WORLD EVENT] Treasure rain round error");
    }
  }, 2 * 60_000);
}

async function stopTreasureRain(bot: TelegramBot): Promise<void> {
  if (_rainTimer) { clearInterval(_rainTimer); _rainTimer = null; }
  logger.warn({ rounds: _rainRounds }, "[WORLD EVENT] Treasure rain ended");
  const chats = await getAllChats();
  const msg = `🎁 *Hujan Harta Berakhir!*\n\nTotal *${_rainRounds} putaran* bonus dibagikan!\n_Sampai jumpa di event berikutnya!_ 🌟`;
  for (const chat of chats) {
    try { await bot.sendMessage(chat.chatId, msg, { parse_mode: "Markdown" }); await delay(150); } catch {}
  }
}

// ===========================
// CHAOS SWITCH
// ===========================

export async function triggerChaosSwitch(bot: TelegramBot): Promise<{ pairs: number }> {
  logger.warn("[CHAOS SWITCH] Triggered");
  const players = await getAllPlayers();
  if (players.length < 2) return { pairs: 0 };

  const shuffled = [...players].sort(() => Math.random() - 0.5);
  const swapLog: string[] = [];
  let pairs = 0;

  for (let i = 0; i + 1 < shuffled.length; i += 2) {
    const a = shuffled[i]!;
    const b = shuffled[i + 1]!;
    try {
      await updatePlayer(a.telegramId, { cash: b.cash });
      await updatePlayer(b.telegramId, { cash: a.cash });
      await addTransaction(a.id, "chaos_switch", b.cash - a.cash, `🌀 Chaos Switch: tukar cash dengan ${b.characterName}`);
      await addTransaction(b.id, "chaos_switch", a.cash - b.cash, `🌀 Chaos Switch: tukar cash dengan ${a.characterName}`);
      swapLog.push(`🔄 *${a.characterName}* (${a.cash.toLocaleString()}) ↔ *${b.characterName}* (${b.cash.toLocaleString()})`);
      pairs++;
    } catch (err) {
      logger.error({ err }, "[CHAOS SWITCH] Error swapping pair");
    }
  }

  const chats = await getAllChats();
  const ann = [
    `🌀 *CHAOS SWITCH TERJADI!*`,
    ``,
    `Cash semua pemain diacak dan ditukar secara random!`,
    ``,
    `🔄 *Pasangan yang bertukar:*`,
    ...swapLog.slice(0, 10),
    swapLog.length > 10 ? `_...dan ${swapLog.length - 10} pasangan lainnya_` : "",
    ``,
    `💡 Cek cash barumu dengan /profil`,
  ].filter(l => l !== "").join("\n");

  for (const chat of chats) {
    try { await bot.sendMessage(chat.chatId, ann, { parse_mode: "Markdown" }); await delay(150); } catch {}
  }

  logger.warn({ pairs }, "[CHAOS SWITCH] Completed");
  return { pairs };
}

// ===========================
// HELPER
// ===========================

function delay(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }
