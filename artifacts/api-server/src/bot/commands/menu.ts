import TelegramBot from "node-telegram-bot-api";
import { getPlayer, getRichestPlayer } from "../db.js";
import { getCurrentEvent } from "../events.js";

export async function handleMenu(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  const name = player ? player.characterName : (msg.from?.first_name ?? "Petualang");
  const event = getCurrentEvent();

  // Bounty target announcement
  let bountyLine = "";
  if (event.bountyHunter) {
    const richest = await getRichestPlayer();
    if (richest) {
      bountyLine = `\n🎯 *Target Bounty:* ${richest.characterName} _(${(richest.cash + richest.bankBalance).toLocaleString()} Emas)_`;
      if (player && richest.telegramId === player.telegramId) {
        bountyLine += "\n⚠️ *KAMU ADALAH TARGET BOUNTY!*";
      }
    }
  }

  const text = `🏰 *MENU UTAMA — RPG BANKING*

Halo, *${name}*!
${event.emoji} *Event:* ${event.name}${bountyLine}

━━━━━━━━━━━━━━━
👤 *KARAKTER*
/daftar [nama] [kelas] — Buat karakter
/profil — Lihat profil
/kelas — Info semua kelas
/skill — Info & aktifkan skill kelas

━━━━━━━━━━━━━━━
🏪 *TOKO*
/toko — Lihat & beli item _(ganti nama, kelas, buff)_
/beli [item] [arg] — Beli item

━━━━━━━━━━━━━━━
📅 *HARIAN*
/daily — Ambil reward login harian
/event — Lihat event aktif sekarang

━━━━━━━━━━━━━━━
💼 *AKSI*
/kerja — Bekerja _(cooldown 30 menit)_
/rampok — Rampok pemain
/duel [nama] — Tantang duel
/heist [1-5] — Heist besar
/target\\_heist — Daftar target heist

━━━━━━━━━━━━━━━
🎰 *KASINO*
/gamble — Info kasino
/coinflip [taruhan] — Lempar koin
/dice [taruhan] — Dadu vs bot
/slot [taruhan] — Mesin slot
/tebak [angka] [taruhan] — Tebak 1-10

━━━━━━━━━━━━━━━
🏦 *BANK*
/bank | /deposit | /tarik | /transfer

━━━━━━━━━━━━━━━
🏆 *PERINGKAT*
/top — Terkaya | /toplevel — Level tertinggi`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
