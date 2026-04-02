import TelegramBot from "node-telegram-bot-api";
import { getPlayer } from "../db.js";
import { CLASSES, calcLevel, expForNextLevel } from "../constants.js";

export async function handleProfile(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  const classData = CLASSES[player.characterClass as keyof typeof CLASSES]!;
  const hpBar = makeBar(player.hp, player.maxHp, 10);
  const expBar = makeBar(player.exp % 100, 100, 10);
  const jailStatus = player.isInJail
    ? `\n🔒 *STATUS: DALAM PENJARA*`
    : "";

  const text = `
👤 *PROFIL KARAKTER*${jailStatus}

🏷️ Nama: *${player.characterName}*
${classData.emoji} Kelas: *${classData.name}*
⚡ Level: *${player.level}* (EXP: ${player.exp % 100}/100)
${expBar}

❤️ HP: *${player.hp}/${player.maxHp}*
${hpBar}

⚔️ Attack: *${player.attack}*
🛡️ Defense: *${player.defense}*

💰 Cash: *${player.cash.toLocaleString()} Emas*
🏦 Bank: *${player.bankBalance.toLocaleString()} Emas*
💎 Total Aset: *${(player.cash + player.bankBalance).toLocaleString()} Emas*

📊 Statistik Perampokan:
✅ Berhasil: *${player.totalRobSuccess}x*
❌ Gagal: *${player.totalRobFailed}x*
  `;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

function makeBar(current: number, max: number, length: number): string {
  const filled = Math.round((current / max) * length);
  const empty = length - filled;
  return `[${"█".repeat(filled)}${"░".repeat(empty)}]`;
}
