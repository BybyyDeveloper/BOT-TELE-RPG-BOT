import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { getCurrentEvent, formatEventTimeLeft } from "../events.js";
import { CLASSES } from "../constants.js";

const DAILY_REWARDS: Array<{ cash: number; exp: number; hpRestore: boolean; label: string }> = [
  { cash: 100,  exp: 0,  hpRestore: false, label: "💰 100 Emas" },
  { cash: 200,  exp: 0,  hpRestore: false, label: "💰 200 Emas" },
  { cash: 350,  exp: 15, hpRestore: false, label: "💰 350 Emas + ⚡15 EXP" },
  { cash: 500,  exp: 0,  hpRestore: false, label: "💰 500 Emas" },
  { cash: 700,  exp: 30, hpRestore: false, label: "💰 700 Emas + ⚡30 EXP" },
  { cash: 900,  exp: 0,  hpRestore: false, label: "💰 900 Emas" },
  { cash: 1500, exp: 75, hpRestore: true,  label: "💰 1500 Emas + ⚡75 EXP + ❤️ HP Penuh" },
];

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth() === b.getMonth() &&
         a.getDate() === b.getDate();
}

function isConsecutiveDay(last: Date, now: Date): boolean {
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  return isSameDay(last, yesterday);
}

export async function handleDailyLogin(bot: TelegramBot, msg: TelegramBot.Message) {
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
    const hours = Math.floor(msLeft / 3600000);
    const mins = Math.floor((msLeft % 3600000) / 60000);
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

  const rewardIndex = newStreak - 1;
  const reward = DAILY_REWARDS[rewardIndex]!;

  const weekMultiplier = Math.floor(player.loginStreak / 7);
  const bonusCash = Math.floor(reward.cash * (weekMultiplier * 0.1));
  const totalCash = reward.cash + bonusCash;

  const classData = CLASSES[player.characterClass as keyof typeof CLASSES];
  const updates: Partial<typeof player> = {
    cash: player.cash + totalCash,
    loginStreak: newStreak,
    lastDailyLogin: now,
  };

  if (reward.hpRestore && classData) {
    updates.hp = player.maxHp;
  }

  await updatePlayer(telegramId, updates);
  await addTransaction(player.id, "daily_login", totalCash, `Daily login hari ke-${newStreak}`);

  if (reward.exp > 0) {
    await giveExpAndLevel(telegramId, reward.exp);
  }

  const streakEmoji = ["1️⃣","2️⃣","3️⃣","4️⃣","5️⃣","6️⃣","7️⃣"];
  const progressBar = DAILY_REWARDS.map((_, i) =>
    i < newStreak ? "🟨" : "⬛"
  ).join("");

  let text = `
🎁 *DAILY LOGIN — HARI KE-${newStreak}*

${progressBar}

🏆 Reward: *${reward.label}*
${bonusCash > 0 ? `🌟 Bonus Minggu ke-${weekMultiplier + 1}: *+${bonusCash.toLocaleString()} Emas*` : ""}
${reward.hpRestore ? "❤️ *HP dipulihkan penuh!*" : ""}

💼 Cash sekarang: *${(player.cash + totalCash).toLocaleString()} Emas*
🔥 Login streak: *${newStreak}/7 hari*

${newStreak === 7 ? "🎉 *STREAK MINGGUAN SELESAI!* Mulai lagi besok!" : `📅 Besok: *${DAILY_REWARDS[rewardIndex + 1]?.label ?? "Streak reset"}*`}
  `;

  await bot.sendMessage(chatId, text.trim(), { parse_mode: "Markdown" });
}

export async function handleDailyEvent(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const event = getCurrentEvent();
  const timeLeft = formatEventTimeLeft();

  const bonuses: string[] = [];
  if (event.workMultiplier > 1) bonuses.push(`💼 Kerja: upah x${event.workMultiplier}`);
  if (event.robBonusChance > 0) bonuses.push(`🦹 Rampok: +${Math.round(event.robBonusChance * 100)}% sukses, loot lebih besar`);
  if (event.slotMultiplier > 1) bonuses.push(`🎰 Slot: kemenangan x${event.slotMultiplier}`);
  if (event.duelRewardMultiplier > 1) bonuses.push(`⚔️ Duel: hadiah x${event.duelRewardMultiplier}`);
  if (event.heistBonusChance > 0) bonuses.push(`🏴‍☠️ Heist: +${Math.round(event.heistBonusChance * 100)}% sukses`);
  if (event.expMultiplier > 1) bonuses.push(`⚡ EXP: x${event.expMultiplier}`);
  if (event.noJailOnFail) bonuses.push(`🕊️ Bebas penjara jika rampok/heist gagal`);
  if (event.bonusGoldMax > 0) bonuses.push(`💎 Kerja: bonus emas ${event.bonusGoldMin.toLocaleString()}-${event.bonusGoldMax.toLocaleString()}`);

  const text = `
${event.emoji} *EVENT AKTIF: ${event.name.toUpperCase()}*

📢 ${event.description}

🎯 *Bonus Aktif:*
${bonuses.map(b => `• ${b}`).join("\n")}

⏰ Event berganti dalam: *${timeLeft}*

💡 Event berganti tiap 8 jam. Ada 8 event berbeda!
  `;

  await bot.sendMessage(chatId, text.trim(), { parse_mode: "Markdown" });
}
