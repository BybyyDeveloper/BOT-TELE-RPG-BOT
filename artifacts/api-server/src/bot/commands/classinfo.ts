import TelegramBot from "node-telegram-bot-api";
import { CLASSES } from "../constants.js";

export async function handleClassInfo(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;

  let text = `📚 *INFO KELAS KARAKTER*\n\n`;

  for (const [key, cls] of Object.entries(CLASSES)) {
    text += `${cls.emoji} *${cls.name}*\n`;
    text += `❤️ HP: ${cls.hp} | ⚔️ ATK: ${cls.attack} | 🛡️ DEF: ${cls.defense}\n`;
    text += `📝 ${cls.description}\n`;
    if (key === "rogue") text += `🌟 _Bonus: +15% peluang rampok, +10% peluang heist_\n`;
    text += `\n`;
  }

  text += `💡 Setiap naik level: HP +10, ATK +2, DEF +1`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
