import TelegramBot from "node-telegram-bot-api";
import { getPlayer, createPlayer } from "../db.js";
import { CLASSES } from "../constants.js";

export async function handleRegister(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  const username = msg.from?.username ?? msg.from?.first_name ?? "Unknown";
  if (!telegramId) return;

  const existing = await getPlayer(telegramId);
  if (existing) {
    await bot.sendMessage(chatId, `❌ Kamu sudah punya karakter bernama *${existing.characterName}*!\n\nGunakan /profil untuk melihat karaktermu.`, { parse_mode: "Markdown" });
    return;
  }

  if (args.length < 2) {
    await bot.sendMessage(
      chatId,
      `❌ Format salah!\n\nGunakan: \`/daftar [nama] [kelas]\`\n\nKelas: \`warrior\`, \`mage\`, \`rogue\`, \`cleric\`\n\nContoh: \`/daftar Aragorn warrior\``,
      { parse_mode: "Markdown" }
    );
    return;
  }

  const characterName = args[0]!;
  const characterClass = args[1]!.toLowerCase();

  if (!Object.keys(CLASSES).includes(characterClass)) {
    await bot.sendMessage(
      chatId,
      `❌ Kelas tidak valid!\n\nKelas yang tersedia:\n⚔️ \`warrior\`\n🔮 \`mage\`\n🗡️ \`rogue\`\n✨ \`cleric\``,
      { parse_mode: "Markdown" }
    );
    return;
  }

  if (characterName.length < 2 || characterName.length > 20) {
    await bot.sendMessage(chatId, `❌ Nama karakter harus antara 2-20 karakter!`);
    return;
  }

  const classData = CLASSES[characterClass as keyof typeof CLASSES]!;

  const player = await createPlayer({
    telegramId,
    username,
    characterName,
    characterClass,
    level: 1,
    exp: 0,
    hp: classData.hp,
    maxHp: classData.hp,
    attack: classData.attack,
    defense: classData.defense,
    cash: 500,
    bankBalance: 0,
    isInJail: false,
    jailUntil: null,
    lastWork: null,
    lastRob: null,
    lastHeist: null,
    lastDuel: null,
    totalRobSuccess: 0,
    totalRobFailed: 0,
  });

  const text = `
🎉 *KARAKTER BERHASIL DIBUAT!* 🎉

👤 Nama: *${player.characterName}*
${classData.emoji} Kelas: *${classData.name}*
⚡ Level: *1*
❤️ HP: *${classData.hp}/${classData.hp}*
⚔️ Attack: *${classData.attack}*
🛡️ Defense: *${classData.defense}*
💰 Cash: *500 Emas*
🏦 Bank: *0 Emas*

_${classData.description}_

Gunakan /menu untuk melihat semua perintah!
  `;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
