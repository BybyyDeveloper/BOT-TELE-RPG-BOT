import TelegramBot from "node-telegram-bot-api";
import { getPlayer } from "../db.js";
import { GOLD_TO_RUPIAH_RATE } from "../constants.js";

function getOwnerId(): number | null {
  const id = process.env.OWNER_ID;
  if (!id) return null;
  const num = parseInt(id);
  return isNaN(num) ? null : num;
}

export async function handleExchange(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  args: string[],
) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(
      chatId,
      `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`,
    );
    return;
  }

  const amountStr = args[0];
  if (!amountStr) {
    await bot.sendMessage(
      chatId,
      [
        `💱 *KONVERSI EMAS → RUPIAH*`,
        ``,
        `Rate saat ini: *1.000.000 Emas = Rp${(1000000 * GOLD_TO_RUPIAH_RATE).toLocaleString("id-ID")}*`,
        ``,
        `Cara pakai: \`/tukarkan [jumlah]\``,
        `Contoh: \`/tukarkan 1000\``,
        ``,
        `💰 Cash kamu: *${player.cash.toLocaleString()} Emas*`,
        `💎 Max konversi: *Rp${(player.cash * GOLD_TO_RUPIAH_RATE).toLocaleString("id-ID")}*`,
      ].join("\n"),
      { parse_mode: "Markdown" },
    );
    return;
  }

  const amount = parseInt(amountStr.replace(/[.,]/g, ""));
  if (isNaN(amount) || amount <= 0) {
    await bot.sendMessage(
      chatId,
      `❌ Jumlah tidak valid!\n\nContoh: \`/tukarkan 1000\``,
      { parse_mode: "Markdown" },
    );
    return;
  }

  if (amount > player.cash) {
    await bot.sendMessage(
      chatId,
      `❌ *Cash tidak cukup!*\n\n💰 Cash kamu: *${player.cash.toLocaleString()} Emas*\n📉 Kurang: *${(amount - player.cash).toLocaleString()} Emas*`,
      { parse_mode: "Markdown" },
    );
    return;
  }

  const rupiah = amount * GOLD_TO_RUPIAH_RATE;
  const ownerId = getOwnerId();
  const ownerUsername = process.env.OWNER_USERNAME ?? "owner";

  const text = [
    `💱 *PERMINTAAN KONVERSI EMAS*`,
    ``,
    `👤 *${player.characterName}* (@${player.username})`,
    ``,
    `🪙 Emas: *${amount.toLocaleString()} Emas*`,
    `💵 Nilai Rupiah: *Rp${rupiah.toLocaleString("id-ID")}*`,
    `📊 Rate: *1 Emas = Rp${GOLD_TO_RUPIAH_RATE.toLocaleString("id-ID")}*`,
    ``,
    `━━━━━━━━━━━━━━━━━━`,
    `⚠️ *SEGERA HUBUNGI OWNER* untuk mengecek ketersediaan saldo!`,
    ``,
    `📌 _Saldo tidak selalu tersedia. Semua saldo berasal dari donasi pemain, jadi support kalian adalah untuk kalian juga!_`,
    ``,
    `💡 Tunjukkan pesan ini ke owner sebagai bukti permintaan.`,
  ].join("\n");

  const keyboard: TelegramBot.InlineKeyboardMarkup = {
    inline_keyboard: [
      ownerId
        ? [{ text: "💬 Hubungi Owner", url: `tg://user?id=${ownerId}` }]
        : [
            {
              text: `💬 Hubungi @${ownerUsername}`,
              url: `https://t.me/${ownerUsername}`,
            },
          ],
    ],
  };

  await bot.sendMessage(chatId, text, {
    parse_mode: "Markdown",
    reply_markup: keyboard,
  });
}
