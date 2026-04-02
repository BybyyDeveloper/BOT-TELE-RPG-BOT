import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { WORK_JOBS, WORK_COOLDOWN_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent } from "../events.js";

export async function handleWork(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  if (player.isInJail) {
    const jailTimeLeft = player.jailUntil ? player.jailUntil.getTime() - Date.now() : 0;
    if (jailTimeLeft > 0) {
      await bot.sendMessage(chatId, `🔒 Kamu sedang dalam penjara!\n\n⏳ Bebas dalam: *${formatCooldown(jailTimeLeft)}*`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { isInJail: false, jailUntil: null });
  }

  if (player.lastWork) {
    const timeSinceWork = Date.now() - player.lastWork.getTime();
    if (timeSinceWork < WORK_COOLDOWN_MS) {
      const remaining = WORK_COOLDOWN_MS - timeSinceWork;
      await bot.sendMessage(chatId, `⏳ Kamu masih lelah bekerja!\n\nIstirahat dulu selama *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
      return;
    }
  }

  const event = getCurrentEvent();
  const job = WORK_JOBS[Math.floor(Math.random() * WORK_JOBS.length)]!;

  let baseEarned = randomInt(job.minPay, job.maxPay);
  const bonuses: string[] = [];

  // Mage skill buff: 2.5x pay
  const mageBuff = player.activeBuffType === "mage_buff";
  if (mageBuff) {
    baseEarned = Math.floor(baseEarned * 2.5);
    bonuses.push("✨ *Mantra Emas aktif!* (2.5x upah)");
    await updatePlayer(telegramId, { activeBuffType: null });
  }

  // Mage passive: 25% critical work
  if (!mageBuff && player.characterClass === "mage" && Math.random() < 0.25) {
    baseEarned = Math.floor(baseEarned * 1.5);
    bonuses.push("🔮 *Critical work!* (+50% bonus, passive Mage)");
  }

  // Event bonus
  if (event.workMultiplier > 1) {
    baseEarned = Math.floor(baseEarned * event.workMultiplier);
    bonuses.push(`${event.emoji} *Event ${event.name}!* (x${event.workMultiplier} upah)`);
  }

  // Gold Rush bonus
  let bonusGold = 0;
  if (event.bonusGoldMax > 0 && Math.random() < 0.4) {
    bonusGold = randomInt(event.bonusGoldMin, event.bonusGoldMax);
    bonuses.push(`💎 *Demam Emas!* Bonus +${bonusGold.toLocaleString()} Emas`);
  }

  const totalEarned = baseEarned + bonusGold;
  const expGain = Math.floor(job.expGain * event.expMultiplier);

  await updatePlayer(telegramId, { cash: player.cash + totalEarned, lastWork: new Date() });
  await addTransaction(player.id, "work", totalEarned, `Bekerja sebagai ${job.name}`);
  const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

  let text = `${job.emoji} *KERJA: ${job.name.toUpperCase()}*\n\nKamu berhasil menyelesaikan pekerjaan!\n\n`;
  text += `💰 Upah: *+${totalEarned.toLocaleString()} Emas*\n`;
  text += `⚡ EXP: *+${expGain}*\n`;
  text += `💼 Total Cash: *${(player.cash + totalEarned).toLocaleString()} Emas*\n`;
  if (bonuses.length > 0) text += `\n${bonuses.join("\n")}`;
  text += `\n\n⏰ Bekerja lagi dalam 1 menit`;
  if (leveled) text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}! Statistikmu meningkat!`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
