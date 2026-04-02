import TelegramBot from "node-telegram-bot-api";
import { getPlayer } from "../db.js";
import { getCurrentEvent } from "../events.js";

export async function handleMenu(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  const name = player ? player.characterName : (msg.from?.first_name ?? "Petualang");
  const event = getCurrentEvent();

  const text = [
    "🏰 *MENU UTAMA — RPG BANKING*",
    "",
    `Halo, *${name}*\\!`,
    `${event.emoji} *Event:* ${event.name}`,
    "",
    "━━━━━━━━━━━━━━━",
    "👤 *KARAKTER*",
    "/daftar \\[nama\\] \\[kelas\\] — Buat karakter",
    "/profil — Lihat profil",
    "/kelas — Info semua kelas",
    "/skill — Info & aktifkan skill kelas",
    "",
    "━━━━━━━━━━━━━━━",
    "📅 *HARIAN*",
    "/daily — Ambil reward login harian",
    "/event — Lihat event aktif sekarang",
    "",
    "━━━━━━━━━━━━━━━",
    "💼 *AKSI*",
    "/kerja — Bekerja \\(cooldown 30 menit\\)",
    "/rampok — Rampok pemain",
    "/duel \\[nama\\] — Tantang duel",
    "/heist \\[1\\-5\\] — Heist besar",
    "/targetheist — Daftar target heist",
    "",
    "━━━━━━━━━━━━━━━",
    "🎰 *KASINO*",
    "/kasino — Info kasino",
    "/koin \\[taruhan\\] — Lempar koin",
    "/dadu \\[taruhan\\] — Dadu vs bot",
    "/slot \\[taruhan\\] — Mesin slot",
    "/tebaknomor \\[angka\\] \\[taruhan\\] — Tebak 1\\-10",
    "",
    "━━━━━━━━━━━━━━━",
    "🏦 *BANK*",
    "/bank \\| /deposit \\| /tarik \\| /transfer",
    "",
    "━━━━━━━━━━━━━━━",
    "🏆 *PERINGKAT*",
    "/top — Terkaya \\| /toplevel — Level tertinggi",
  ].join("\n");

  await bot.sendMessage(chatId, text, { parse_mode: "MarkdownV2" });
}
