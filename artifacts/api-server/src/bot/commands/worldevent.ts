import TelegramBot from "node-telegram-bot-api";
import { getPlayer } from "../db.js";
import { attackBoss, getBossInfo } from "../world-events.js";

export async function handleAttackBoss(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  if (player.isInJail) {
    await bot.sendMessage(chatId, `🔒 Kamu tidak bisa menyerang boss dari dalam penjara!`);
    return;
  }

  await attackBoss(bot, msg, {
    telegramId: player.telegramId,
    characterName: player.characterName,
    attack: player.attack,
    level: player.level,
  });
}

export async function handleBossInfo(bot: TelegramBot, msg: TelegramBot.Message) {
  await getBossInfo(bot, msg);
}
