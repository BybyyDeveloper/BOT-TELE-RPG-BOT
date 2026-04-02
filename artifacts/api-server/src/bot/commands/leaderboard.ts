import TelegramBot from "node-telegram-bot-api";
import { getAllPlayers } from "../db.js";
import { CLASSES } from "../constants.js";

export async function handleLeaderboard(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;

  const players = await getAllPlayers();

  const sorted = [...players].sort((a, b) => (b.cash + b.bankBalance) - (a.cash + a.bankBalance));
  const top10 = sorted.slice(0, 10);

  if (top10.length === 0) {
    await bot.sendMessage(chatId, `📊 Belum ada pemain yang terdaftar!`);
    return;
  }

  const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];

  let text = `🏆 *PAPAN PERINGKAT TERKAYA*\n\n`;
  top10.forEach((p, i) => {
    const classEmoji = CLASSES[p.characterClass as keyof typeof CLASSES]?.emoji ?? "👤";
    const total = p.cash + p.bankBalance;
    text += `${medals[i]} ${classEmoji} *${p.characterName}* (Lv.${p.level})\n`;
    text += `   💰 ${total.toLocaleString()} Emas\n\n`;
  });

  const requester = msg.from?.id;
  if (requester) {
    const myRank = sorted.findIndex(p => p.telegramId === requester) + 1;
    if (myRank > 10) {
      const me = sorted[myRank - 1]!;
      text += `\n─────────────\n📍 Rankmu: *#${myRank}* - ${(me.cash + me.bankBalance).toLocaleString()} Emas`;
    }
  }

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

export async function handleLeaderboardLevel(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;

  const players = await getAllPlayers();
  const sorted = [...players].sort((a, b) => b.level - a.level || b.exp - a.exp);
  const top10 = sorted.slice(0, 10);

  if (top10.length === 0) {
    await bot.sendMessage(chatId, `📊 Belum ada pemain yang terdaftar!`);
    return;
  }

  const medals = ["🥇", "🥈", "🥉", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];

  let text = `⚡ *PAPAN PERINGKAT LEVEL TERTINGGI*\n\n`;
  top10.forEach((p, i) => {
    const classEmoji = CLASSES[p.characterClass as keyof typeof CLASSES]?.emoji ?? "👤";
    text += `${medals[i]} ${classEmoji} *${p.characterName}*\n`;
    text += `   ⚡ Level ${p.level} | EXP: ${p.exp}\n\n`;
  });

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
