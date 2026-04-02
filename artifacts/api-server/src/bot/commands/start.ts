import TelegramBot from "node-telegram-bot-api";
import { getPlayer } from "../db.js";

export async function handleStart(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);

  // 🔥 INLINE BUTTON (kayak bot bom angka)
  const keyboard = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: "🔓 CHANNEL", url: "https://t.me/byforby" },
          { text: "🛒 DUKUNGAN", url: "https://t.me/byforby" }
        ],
        [
          {
            text: "➕ TAMBAHKAN KE GRUP",
            url: "https://t.me/mainrpgbot?startgroup=true"
          }
        ],
        [
          { text: "👑 Owner", url: "https://t.me/byybyyaja" }
        ]
      ]
    }
  };

  // 🔥 USER SUDAH TERDAFTAR
  if (player) {
    const text = `Selamat datang kembali, *${player.characterName}* ${
      player.characterClass === "warrior" ? "⚔️" :
      player.characterClass === "mage" ? "🔮" :
      player.characterClass === "rogue" ? "🗡️" :
      "✨"
    }!

Kamu sudah terdaftar. Gunakan /menu untuk melihat semua perintah.

Hubungi owner jika ada kendala.`;

    await bot.sendMessage(chatId, text, {
      parse_mode: "Markdown",
      ...keyboard
    });
    return;
  }

  // 🔥 USER BARU
  const welcomeText = `
🏰 *SELAMAT DATANG DI DUNIA RPG BANKING* 🏰

Di sini kamu bisa:
⚔️ Bekerja untuk mendapatkan emas
🔓 Merampok pemain lain
🏦 Menabung di bank
⚔️ Berduel dengan sesama petualang
🦹 Melakukan heist besar-besaran

*Untuk memulai*, kamu perlu mendaftar karakter terlebih dahulu!

Gunakan perintah:
\`/daftar [nama_karakter] [kelas]\`

Kelas yang tersedia:
⚔️ \`warrior\` - Tangguh & kuat
🔮 \`mage\` - Serangan sihir dahsyat
🗡️ \`rogue\` - Lincah & ahli merampok
✨ \`cleric\` - Penyembuh & bertahan lama

Contoh: \`/daftar Aragorn warrior\`

Hubungi owner jika ada kendala.
`;

  await bot.sendMessage(chatId, welcomeText, {
    parse_mode: "Markdown",
    ...keyboard
  });
}