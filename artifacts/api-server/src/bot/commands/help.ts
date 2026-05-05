import TelegramBot from "node-telegram-bot-api";

function getOwnerId(): number | null {
  const id = process.env.OWNER_ID;
  if (!id) return null;
  const num = parseInt(id);
  return isNaN(num) ? null : num;
}

function isOwner(telegramId: number): boolean {
  return telegramId === getOwnerId();
}

type HelpCategory = {
  id: string;
  label: string;
  emoji: string;
  content: string;
};

const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "aksi",
    label: "Aksi",
    emoji: "⚔️",
    content: [
      `⚔️ *AKSI & COMBAT*`,
      ``,
      `/kerja — Bekerja mendapat emas (CD: 1 menit)`,
      `/rampok — Rampok pemain lain (CD: 5 menit)`,
      `/heist — Heist lokasi (CD: 2 jam)`,
      `/target_heist — Lihat daftar target heist`,
      `/duel [nama] — Tantang duel pemain`,
      `/serangboss — Serang World Boss aktif`,
      `/infoboss — Info World Boss`,
    ].join("\n"),
  },
  {
    id: "bank",
    label: "Bank",
    emoji: "🏦",
    content: [
      `🏦 *BANK & KEUANGAN*`,
      ``,
      `/bank — Info saldo & fitur bank`,
      `/deposit [jumlah/semua] — Simpan ke bank`,
      `/tarik [jumlah/semua] — Ambil dari bank`,
      `/transfer [nama] [jumlah] — Transfer ke pemain`,
      `/tukarkan [jumlah] — Konversi emas → Rupiah`,
    ].join("\n"),
  },
  {
    id: "kasino",
    label: "Kasino",
    emoji: "🎰",
    content: [
      `🎰 *KASINO & JUDI*`,
      ``,
      `/gamble — Menu utama perjudian`,
      `/coinflip [heads/tails] [jumlah] — Lempar koin`,
      `/dice [1-6] [jumlah] — Tebak angka dadu`,
      `/slot [jumlah] — Mesin slot`,
      `/tebak [1-10] [jumlah] — Tebak angka 1-10`,
    ].join("\n"),
  },
  {
    id: "skill",
    label: "Skill",
    emoji: "✨",
    content: [
      `✨ *SKILL & KELAS*`,
      ``,
      `/skill — Gunakan skill kelas aktif`,
      `/skillinfo — Info detail skill & passive`,
      `/kelas — Daftar semua kelas & stat`,
      `/daftar [nama] [kelas] — Buat karakter baru`,
      ``,
      `*Kelas tersedia:* warrior, mage, rogue, cleric, paladin, alchemist`,
    ].join("\n"),
  },
  {
    id: "toko",
    label: "Toko",
    emoji: "🏪",
    content: [
      `🏪 *TOKO KERAJAAN*`,
      ``,
      `/toko — Lihat semua item toko`,
      `/beli [id] — Beli item`,
      ``,
      `*Item tersedia:*`,
      `• rename — Ganti nama karakter`,
      `• kelas — Ganti kelas`,
      `• buff_kerja — 2.5x upah kerja (1x)`,
      `• mega_buff_kerja — 5x upah kerja (1x)`,
      `• buff_rampok — Bebas penjara jika gagal (1x)`,
      `• insurance — Rampok gagal tidak rugi cash`,
      `• buff_heist — +40% sukses heist (1x)`,
      `• heist_master — +70% sukses heist (1x)`,
      `• buff_hp — Restore HP penuh`,
      `• buff_gamble — Judi 2x (1x)`,
      `• casino_vip — Judi 3x (1x)`,
      `• shield_pro — Anti dirampok 1x`,
    ].join("\n"),
  },
  {
    id: "stat",
    label: "Statistik",
    emoji: "📊",
    content: [
      `📊 *STATISTIK & PROFIL*`,
      ``,
      `/profil — Lihat profil karakter`,
      `/top — Leaderboard terkaya`,
      `/toplevel — Leaderboard level tertinggi`,
      `/daily — Ambil hadiah login harian`,
      `/event — Info event aktif sekarang`,
    ].join("\n"),
  },
  {
    id: "event",
    label: "Event",
    emoji: "📅",
    content: [
      `📅 *EVENT & WORLD*`,
      ``,
      `/event — Info event aktif & bonus`,
      `/daily — Hadiah login harian (streak 7 hari)`,
      `/serangboss — Serang World Boss (jika aktif)`,
      `/infoboss — Status & kontributor World Boss`,
      ``,
      `_Event otomatis berganti setiap 8 jam_`,
      `_World Boss bisa diaktifkan owner_`,
    ].join("\n"),
  },
];

function buildMainKeyboard(telegramId: number): TelegramBot.InlineKeyboardMarkup {
  const buttons: TelegramBot.InlineKeyboardButton[][] = [];

  // 2 per row
  for (let i = 0; i < HELP_CATEGORIES.length; i += 2) {
    const row: TelegramBot.InlineKeyboardButton[] = [];
    const cat = HELP_CATEGORIES[i]!;
    row.push({ text: `${cat.emoji} ${cat.label}`, callback_data: `help_cat_${cat.id}` });
    if (HELP_CATEGORIES[i + 1]) {
      const cat2 = HELP_CATEGORIES[i + 1]!;
      row.push({ text: `${cat2.emoji} ${cat2.label}`, callback_data: `help_cat_${cat2.id}` });
    }
    buttons.push(row);
  }

  if (isOwner(telegramId)) {
    buttons.push([{ text: "👑 Owner Panel", callback_data: "owner_main" }]);
  }

  return { inline_keyboard: buttons };
}

function buildBackKeyboard(): TelegramBot.InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: "◀️ Kembali ke Menu", callback_data: "help_main" }]],
  };
}

export async function handleHelp(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const text = [
    `🎮 *HELP — BANK ROBBERY RPG*`,
    ``,
    `Selamat datang di Bot RPG! Pilih kategori:`,
    ``,
    `_Gunakan tombol di bawah untuk navigasi._`,
  ].join("\n");

  await bot.sendMessage(chatId, text, {
    parse_mode: "Markdown",
    reply_markup: buildMainKeyboard(telegramId),
  });
}

export async function handleHelpCallback(bot: TelegramBot, query: TelegramBot.CallbackQuery) {
  const data = query.data ?? "";
  const msg = query.message;
  if (!msg) { await bot.answerCallbackQuery(query.id); return; }

  const telegramId = query.from.id;
  const chatId = msg.chat.id;
  const messageId = msg.message_id;

  if (data === "help_main") {
    const text = [
      `🎮 *HELP — BANK ROBBERY RPG*`,
      ``,
      `Selamat datang di Bot RPG! Pilih kategori:`,
      ``,
      `_Gunakan tombol di bawah untuk navigasi._`,
    ].join("\n");
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: buildMainKeyboard(telegramId) });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith("help_cat_")) {
    const catId = data.replace("help_cat_", "");
    const cat = HELP_CATEGORIES.find(c => c.id === catId);
    if (!cat) { await bot.answerCallbackQuery(query.id, { text: "Kategori tidak ditemukan" }); return; }
    await bot.editMessageText(cat.content, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: buildBackKeyboard() });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  await bot.answerCallbackQuery(query.id);
}
