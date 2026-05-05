import TelegramBot from "node-telegram-bot-api";
import { getAllPlayers, getRichestPlayer, getGlobalStats, getAllChats } from "../db.js";
import { getCurrentEvent, EVENTS } from "../events.js";
import { setManualEvent, clearManualEvent, getManualEventId } from "../state.js";
import { isBossAlive, isTreasureRainActive } from "../world-events.js";
import { logger } from "../../lib/logger.js";

function getOwnerId(): number | null {
  const id = process.env.OWNER_ID;
  if (!id) return null;
  const num = parseInt(id);
  return isNaN(num) ? null : num;
}

function isOwner(telegramId: number): boolean {
  return telegramId === getOwnerId();
}

// =============================================
// KEYBOARDS
// =============================================

function mainMenuKeyboard(): TelegramBot.InlineKeyboardMarkup {
  return {
    inline_keyboard: [
      [
        { text: "📊 Stats", callback_data: "owner_stats" },
        { text: "📅 Event", callback_data: "owner_event" },
      ],
      [
        { text: "💰 Economy", callback_data: "owner_economy" },
        { text: "🧑 Player", callback_data: "owner_player" },
      ],
      [
        { text: "🌍 World Events", callback_data: "owner_world" },
      ],
      [
        { text: "📢 Broadcast", callback_data: "owner_broadcast_info" },
        { text: "❌ Tutup", callback_data: "owner_close" },
      ],
    ],
  };
}

function backKeyboard(to = "owner_main"): TelegramBot.InlineKeyboardMarkup {
  return { inline_keyboard: [[{ text: "◀️ Kembali", callback_data: to }]] };
}

// =============================================
// MAIN COMMAND
// =============================================

export async function handleOwnerMenu(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Kamu bukan owner bot ini.");
    return;
  }

  const event = getCurrentEvent();
  const text = [
    `👑 *OWNER PANEL*`,
    ``,
    `🎉 Event aktif: *${event.emoji} ${event.name}*`,
    `🌍 World Boss: *${isBossAlive() ? "AKTIF ⚔️" : "Tidak ada"}*`,
    `🎁 Hujan Harta: *${isTreasureRainActive() ? "AKTIF 🌧️" : "Tidak ada"}*`,
    ``,
    `Pilih menu:`,
  ].join("\n");

  await bot.sendMessage(chatId, text, {
    parse_mode: "Markdown",
    reply_markup: mainMenuKeyboard(),
  });
}

// =============================================
// CALLBACK HANDLER
// =============================================

export async function handleOwnerCallback(bot: TelegramBot, query: TelegramBot.CallbackQuery) {
  const data = query.data ?? "";
  const msg = query.message;
  if (!msg) { await bot.answerCallbackQuery(query.id); return; }

  const telegramId = query.from.id;
  const chatId = msg.chat.id;
  const messageId = msg.message_id;

  // SECURITY: validate owner on EVERY callback
  if (!isOwner(telegramId)) {
    await bot.answerCallbackQuery(query.id, { text: "❌ Kamu bukan owner!", show_alert: true });
    return;
  }

  // === MAIN MENU ===
  if (data === "owner_main") {
    const event = getCurrentEvent();
    const text = [
      `👑 *OWNER PANEL*`,
      ``,
      `🎉 Event aktif: *${event.emoji} ${event.name}*`,
      `🌍 World Boss: *${isBossAlive() ? "AKTIF ⚔️" : "Tidak ada"}*`,
      `🎁 Hujan Harta: *${isTreasureRainActive() ? "AKTIF 🌧️" : "Tidak ada"}*`,
      ``,
      `Pilih menu:`,
    ].join("\n");
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: mainMenuKeyboard() });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  // === CLOSE ===
  if (data === "owner_close") {
    await bot.editMessageText(`👑 *Owner Panel ditutup.*\n\nGunakan /owner untuk membuka kembali.`, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown" });
    await bot.answerCallbackQuery(query.id, { text: "Panel ditutup" });
    return;
  }

  // === STATS ===
  if (data === "owner_stats") {
    try {
      const stats = await getGlobalStats();
      const richest = await getRichestPlayer();
      const chats = await getAllChats();
      const text = [
        `📊 *STATISTIK BOT*`,
        ``,
        `👥 Total pemain: *${stats.totalPlayers}*`,
        `💰 Total emas beredar: *${stats.totalGold.toLocaleString()} Emas*`,
        `📋 Total transaksi: *${stats.totalTransactions.toLocaleString()}*`,
        `💬 Total chat aktif: *${chats.length}*`,
        richest ? `\n🏆 Terkaya: *${richest.characterName}*\n   Aset: *${(richest.cash + richest.bankBalance).toLocaleString()} Emas*` : "",
      ].filter(l => l !== "").join("\n");
      await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard() });
    } catch {
      await bot.answerCallbackQuery(query.id, { text: "Error mengambil stats", show_alert: true });
      return;
    }
    await bot.answerCallbackQuery(query.id);
    return;
  }

  // === EVENT MENU ===
  if (data === "owner_event") {
    const event = getCurrentEvent();
    const manualId = getManualEventId();
    const autoEvents = EVENTS.filter(e => !e.bankCorruption && !e.bountyHunter && !e.chaosSwitch && !e.kingForADay && !e.ghostMode && !e.revengeMode);
    const manualEvents = EVENTS.filter(e => e.bankCorruption || e.bountyHunter || e.chaosSwitch || e.kingForADay || e.ghostMode || e.revengeMode);

    const eventButtons: TelegramBot.InlineKeyboardButton[][] = [];
    // Auto events (2 per row)
    for (let i = 0; i < autoEvents.length; i += 2) {
      const row: TelegramBot.InlineKeyboardButton[] = [];
      const e1 = autoEvents[i]!;
      row.push({ text: `${e1.emoji} ${e1.name}`, callback_data: `owner_setevent_${e1.id}` });
      if (autoEvents[i + 1]) {
        const e2 = autoEvents[i + 1]!;
        row.push({ text: `${e2.emoji} ${e2.name}`, callback_data: `owner_setevent_${e2.id}` });
      }
      eventButtons.push(row);
    }
    // Manual events
    for (let i = 0; i < manualEvents.length; i += 2) {
      const row: TelegramBot.InlineKeyboardButton[] = [];
      const e1 = manualEvents[i]!;
      row.push({ text: `${e1.emoji} ${e1.name}`, callback_data: `owner_setevent_${e1.id}` });
      if (manualEvents[i + 1]) {
        const e2 = manualEvents[i + 1]!;
        row.push({ text: `${e2.emoji} ${e2.name}`, callback_data: `owner_setevent_${e2.id}` });
      }
      eventButtons.push(row);
    }
    if (manualId) eventButtons.push([{ text: "🔄 Reset ke Auto", callback_data: "owner_clearevent" }]);
    eventButtons.push([{ text: "◀️ Kembali", callback_data: "owner_main" }]);

    const text = [
      `📅 *KELOLA EVENT*`,
      ``,
      `Event aktif: *${event.emoji} ${event.name}*`,
      `Mode: *${manualId ? "Manual (set owner)" : "Otomatis"}*`,
      ``,
      `Pilih event untuk diaktifkan:`,
    ].join("\n");

    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: { inline_keyboard: eventButtons } });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  // === SET EVENT via callback ===
  if (data.startsWith("owner_setevent_")) {
    const eventId = data.replace("owner_setevent_", "");
    const event = EVENTS.find(e => e.id === eventId);
    if (!event) { await bot.answerCallbackQuery(query.id, { text: "Event tidak ditemukan", show_alert: true }); return; }
    setManualEvent(eventId);
    logger.warn({ eventId, setBy: telegramId }, "[OWNER MENU] Event set via inline button");
    await bot.answerCallbackQuery(query.id, { text: `✅ Event "${event.name}" diaktifkan!` });
    // Go back to event menu
    const updEvent = getCurrentEvent();
    await bot.editMessageText(`📅 *Event berhasil diubah!*\n\n${updEvent.emoji} *${updEvent.name}*\n_${updEvent.description}_`, {
      chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard("owner_event"),
    });
    return;
  }

  // === CLEAR EVENT ===
  if (data === "owner_clearevent") {
    clearManualEvent();
    logger.warn({ clearedBy: telegramId }, "[OWNER MENU] Manual event cleared");
    await bot.answerCallbackQuery(query.id, { text: "✅ Event direset ke otomatis" });
    const updEvent = getCurrentEvent();
    await bot.editMessageText(`🔄 *Event direset ke otomatis!*\n\nEvent aktif sekarang: *${updEvent.emoji} ${updEvent.name}*`, {
      chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard("owner_event"),
    });
    return;
  }

  // === ECONOMY ===
  if (data === "owner_economy") {
    const text = [
      `💰 *KELOLA EKONOMI*`,
      ``,
      `Gunakan command teks:`,
      ``,
      `\`/bagicash [jumlah]\` — Bagi cash ke semua`,
      `\`/bagicash [nama] [jumlah]\` — Bagi ke 1 pemain`,
      `\`/setcash [nama] [jumlah]\` — Set cash pemain`,
      `\`/kurangicash [nama] [jumlah]\` — Kurangi cash`,
    ].join("\n");
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard() });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  // === PLAYER MANAGEMENT ===
  if (data === "owner_player") {
    const text = [
      `🧑 *KELOLA PEMAIN*`,
      ``,
      `Gunakan command teks:`,
      ``,
      `\`/bebaskan [nama]\` — Bebaskan dari penjara`,
      `\`/resetcd [nama]\` — Reset semua cooldown`,
      `\`/hapuskarakter [nama]\` — Hapus karakter`,
      ``,
      `⚠️ _/hapuskarakter tidak bisa dibatalkan!_`,
    ].join("\n");
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard() });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  // === WORLD EVENTS ===
  if (data === "owner_world") {
    const text = [
      `🌍 *WORLD EVENTS*`,
      ``,
      `Gunakan command teks:`,
      ``,
      `\`/worldboss [menit]\` — Spawn World Boss`,
      `\`/disaster\` — Trigger Bencana Alam`,
      `\`/treasurerain [menit]\` — Hujan Harta`,
      `\`/chaosswitch\` — Tukar cash random`,
      ``,
      `🌍 Boss: *${isBossAlive() ? "AKTIF" : "Tidak ada"}*`,
      `🎁 Hujan: *${isTreasureRainActive() ? "AKTIF" : "Tidak ada"}*`,
    ].join("\n");
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard() });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  // === BROADCAST INFO ===
  if (data === "owner_broadcast_info") {
    const text = [
      `📢 *BROADCAST*`,
      ``,
      `Gunakan command:`,
      `\`/broadcast [pesan]\` — Kirim ke semua chat`,
      `\`/forward\` — Forward pesan (reply dulu ke pesan target)`,
    ].join("\n");
    await bot.editMessageText(text, { chat_id: chatId, message_id: messageId, parse_mode: "Markdown", reply_markup: backKeyboard() });
    await bot.answerCallbackQuery(query.id);
    return;
  }

  await bot.answerCallbackQuery(query.id);
}
