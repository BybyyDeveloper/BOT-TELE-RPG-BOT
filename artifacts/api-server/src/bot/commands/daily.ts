import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { getCurrentEvent, formatEventTimeLeft } from "../events.js";
import { CLASSES, randomInt } from "../constants.js";
import { applyStatusToReward, formatStatuses } from "../player-status.js";
import { checkAchievements } from "../achievements.js";

// Daily rewards are now randomized within ranges for variety
type DailyTier = { minCash: number; maxCash: number; exp: number; hpRestore: boolean; label: string };

const DAILY_TIERS: DailyTier[] = [
  { minCash: 80,   maxCash: 150,  exp: 0,  hpRestore: false, label: "💰 80-150 Emas" },
  { minCash: 150,  maxCash: 280,  exp: 0,  hpRestore: false, label: "💰 150-280 Emas" },
  { minCash: 280,  maxCash: 420,  exp: 15, hpRestore: false, label: "💰 280-420 Emas + ⚡15 EXP" },
  { minCash: 400,  maxCash: 600,  exp: 0,  hpRestore: false, label: "💰 400-600 Emas" },
  { minCash: 600,  maxCash: 850,  exp: 30, hpRestore: false, label: "💰 600-850 Emas + ⚡30 EXP" },
  { minCash: 800,  maxCash: 1100, exp: 0,  hpRestore: false, label: "💰 800-1100 Emas" },
  { minCash: 1200, maxCash: 1800, exp: 75, hpRestore: true,  label: "💰 1200-1800 Emas + ⚡75 EXP + ❤️ HP Penuh" },
];

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function isConsecutiveDay(last: Date, now: Date): boolean {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return isSameDay(last, yesterday);
}

function isWeekend(): boolean {
  const day = new Date().getDay(); // 0=Sun, 6=Sat
  return day === 0 || day === 6;
}

export async function handleDailyLogin(bot: TelegramBot, msg: TelegramBot.Message): Promise<void> {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, "❌ Kamu belum punya karakter! Gunakan /daftar dulu.");
    return;
  }

  const now = new Date();

  if (player.lastDailyLogin && isSameDay(player.lastDailyLogin, now)) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    const msLeft = tomorrow.getTime() - now.getTime();
    const hours = Math.floor(msLeft / 3_600_000);
    const mins = Math.floor((msLeft % 3_600_000) / 60_000);
    await bot.sendMessage(
      chatId,
      `✅ Kamu sudah login hari ini!\n\n⏳ Login lagi dalam *${hours}j ${mins}m*\n🔥 Streak saat ini: *${player.loginStreak} hari*`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  let newStreak = 1;
  if (player.lastDailyLogin && isConsecutiveDay(player.lastDailyLogin, now)) {
    newStreak = (player.loginStreak % 7) + 1;
  }

  const tier = DAILY_TIERS[newStreak - 1]!;
  // Randomize within range for variety
  let earnedCash = randomInt(tier.minCash, tier.maxCash);

  // [EVENT] Apply event reward multiplier
  const event = getCurrentEvent();
  if (event.rewardMultiplier && event.rewardMultiplier !== 1) {
    earnedCash = Math.floor(earnedCash * event.rewardMultiplier);
  }

  // [STATUS] Apply player status effects
  const { amount: afterStatus, modifiers: statusMods } = applyStatusToReward(telegramId, earnedCash);
  earnedCash = afterStatus;

  // [WEEKEND] Saturday/Sunday bonus +50%
  const weekend = isWeekend();
  if (weekend) earnedCash = Math.floor(earnedCash * 1.5);

  // Long streak bonus: each completed week adds 10%
  const weekMultiplier = Math.floor(player.loginStreak / 7);
  const bonusCash = Math.floor(earnedCash * (weekMultiplier * 0.1));
  const totalCash = earnedCash + bonusCash;

  const classData = CLASSES[player.characterClass as keyof typeof CLASSES];
  const updates: Partial<typeof player> = {
    cash: player.cash + totalCash,
    loginStreak: newStreak,
    lastDailyLogin: now,
  };

  if (tier.hpRestore && classData) updates.hp = player.maxHp;

  await updatePlayer(telegramId, updates);
  await addTransaction(player.id, "daily_login", totalCash, `Daily login hari ke-${newStreak}`);

  if (tier.exp > 0) await giveExpAndLevel(telegramId, tier.exp);

  // [ACHIEVEMENT] check (async, persists to DB)
  const updatedPlayer = { ...player, cash: player.cash + totalCash };
  const { totalGold: achGold, message: achMsg } = await checkAchievements(updatedPlayer, { actionType: "work" });
  if (achGold > 0) {
    await updatePlayer(telegramId, { cash: player.cash + totalCash + achGold });
    await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
  }

  const progressBar = DAILY_TIERS.map((_, i) => i < newStreak ? "🟨" : "⬛").join("");
  const statusStr = formatStatuses(telegramId);

  let text = `
🎁 *DAILY LOGIN — HARI KE-${newStreak}*

${progressBar}

🏆 Reward: *${totalCash.toLocaleString()} Emas*${tier.exp > 0 ? ` + ⚡${tier.exp} EXP` : ""}${tier.hpRestore ? " + ❤️ HP Penuh" : ""}
${weekend ? "🗓️ *Weekend Bonus:* +50% cash!" : ""}
${bonusCash > 0 ? `🌟 Bonus Minggu ke-${weekMultiplier + 1}: *+${bonusCash.toLocaleString()} Emas*` : ""}
${event.rewardMultiplier && event.rewardMultiplier !== 1 ? `${event.emoji} *${event.name}:* reward ×${event.rewardMultiplier}` : ""}
${statusMods.length > 0 ? statusMods.join("\n") : ""}
${statusStr ? `🔮 *Status aktif:* ${statusStr}` : ""}

💼 Cash sekarang: *${(player.cash + totalCash).toLocaleString()} Emas*
🔥 Login streak: *${newStreak}/7 hari*

${newStreak === 7 ? "🎉 *STREAK MINGGUAN SELESAI!* Mulai lagi besok!" : `📅 Besok: *${DAILY_TIERS[newStreak]?.label ?? "Streak reset"}*`}
  `.trim().replace(/\n{3,}/g, "\n\n");

  if (achMsg) text += `\n${achMsg}`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

export async function handleDailyEvent(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const event = getCurrentEvent();
  const timeLeft = formatEventTimeLeft();

  const bonuses: string[] = [];
  if (event.workMultiplier > 1) bonuses.push(`💼 Kerja: upah x${event.workMultiplier}`);
  if (event.rewardMultiplier && event.rewardMultiplier !== 1) bonuses.push(`💰 Semua reward: ×${event.rewardMultiplier}${event.rewardMultiplier < 1 ? " 📜" : " 🍀"}`);
  if (event.successBonus) bonuses.push(`✅ Peluang sukses: +${Math.round(event.successBonus * 100)}%`);
  if (event.robBonusChance > 0) bonuses.push(`🦹 Rampok: +${Math.round(event.robBonusChance * 100)}% sukses`);
  if (event.slotMultiplier > 1) bonuses.push(`🎰 Slot: kemenangan x${event.slotMultiplier}`);
  if (event.duelRewardMultiplier > 1) bonuses.push(`⚔️ Duel: hadiah x${event.duelRewardMultiplier}`);
  if (event.heistBonusChance > 0) bonuses.push(`🏴‍☠️ Heist: +${Math.round(event.heistBonusChance * 100)}% sukses`);
  if (event.expMultiplier > 1) bonuses.push(`⚡ EXP: x${event.expMultiplier}`);
  if (event.noJailOnFail) bonuses.push(`🕊️ Bebas penjara jika rampok/heist gagal`);
  if (event.bonusGoldMax > 0) bonuses.push(`💎 Kerja: bonus emas ${event.bonusGoldMin.toLocaleString()}-${event.bonusGoldMax.toLocaleString()}`);
  if (event.crimeMultiplier && event.crimeMultiplier > 1) bonuses.push(`🌑 Loot kejahatan: ×${event.crimeMultiplier}`);
  if (event.penaltyMultiplier && event.penaltyMultiplier > 1) bonuses.push(`☠️ Hukuman: ×${event.penaltyMultiplier} (lebih berat!)`);
  if (event.cooldownReduction) bonuses.push(`⏸️ Cooldown dikurangi ${Math.round(event.cooldownReduction * 100)}%`);
  if (event.ghostMode) bonuses.push(`👻 Rampok: korban tidak diberi tahu`);
  if (event.blackMarket) bonuses.push(`🕵️ Loot kejahatan: +30% bonus`);
  if (event.doubleOrNothing) bonuses.push(`🎲 Kerja & heist: 50% dapat 2x, 50% dapat 0`);
  if (event.revengeMode) bonuses.push(`🔥 Korban rampok mendapat buff Balas Dendam`);
  if (event.kingForADay) bonuses.push(`👑 Pemain terkaya mendapat buff Raja Sehari`);
  if (event.bountyHunter) bonuses.push(`🎯 Pemain terkaya = target bounty yang selalu bisa dirampok`);

  const weekend = isWeekend();

  const text = `
${event.emoji} *EVENT AKTIF: ${event.name.toUpperCase()}*

📢 ${event.description}

🎯 *Bonus Aktif:*
${bonuses.map(b => `• ${b}`).join("\n")}

${weekend ? "🗓️ *Weekend!* Daily login +50% cash bonus!\n" : ""}⏰ Event berganti dalam: *${timeLeft}*

💡 Ketik /profil untuk lihat status aktifmu
  `.trim();

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
