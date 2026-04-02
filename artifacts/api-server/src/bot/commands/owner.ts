import TelegramBot from "node-telegram-bot-api";
import { getAllChats, markChatInactive, freeFromJail, resetAllCooldowns, flushAllBankToCash, refundCashToBank, getAllPlayers } from "../db.js";
import { setManualEvent, clearManualEvent, getManualEventId, getManualEventEndsAt } from "../state.js";
import { EVENTS, getCurrentEvent, getEventById } from "../events.js";
import { logger } from "../../lib/logger.js";

function getOwnerId(): number | null {
  const id = process.env.OWNER_ID;
  if (!id) return null;
  const num = parseInt(id);
  return isNaN(num) ? null : num;
}

function isOwner(telegramId: number): boolean {
  const ownerId = getOwnerId();
  if (!ownerId) return false;
  return telegramId === ownerId;
}

// =====================================
// BROADCAST
// =====================================

export async function handleBroadcast(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const text = args.join(" ").trim();
  if (!text) {
    await bot.sendMessage(chatId, "❌ Masukkan pesan yang ingin dikirim!\n\nContoh: `/broadcast Halo semua, ada update baru!`", { parse_mode: "Markdown" });
    return;
  }

  const chats = await getAllChats();
  if (chats.length === 0) {
    await bot.sendMessage(chatId, "⚠️ Belum ada chat yang terdaftar.");
    return;
  }

  const statusMsg = await bot.sendMessage(chatId, `📡 Memulai broadcast ke *${chats.length}* chat...`, { parse_mode: "Markdown" });

  let success = 0;
  let failed = 0;

  for (const chat of chats) {
    try {
      await bot.sendMessage(chat.chatId, `📢 *PENGUMUMAN*\n\n${text}`, { parse_mode: "Markdown" });
      success++;
      await delay(100);
    } catch (err: any) {
      failed++;
      const errCode = err?.response?.body?.error_code;
      if (errCode === 403 || errCode === 400) {
        await markChatInactive(chat.chatId);
      }
      logger.warn({ chatId: chat.chatId, err: err?.message }, "Broadcast gagal ke chat");
    }
  }

  const summary = `
✅ *Broadcast Selesai!*

📤 Total: *${chats.length}* chat
✅ Berhasil: *${success}*
❌ Gagal: *${failed}*
${failed > 0 ? `\n⚠️ Chat yang gagal sudah ditandai nonaktif.` : ""}
  `.trim();

  await bot.editMessageText(summary, { chat_id: chatId, message_id: statusMsg.message_id, parse_mode: "Markdown" });
}

// =====================================
// FORWARD
// =====================================

export async function handleForward(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const replyTo = msg.reply_to_message;
  if (!replyTo) {
    await bot.sendMessage(chatId, "❌ Reply ke pesan yang ingin di-forward!\n\nCaranya: reply ke pesan lalu ketik `/forward`", { parse_mode: "Markdown" });
    return;
  }

  const chats = await getAllChats();
  if (chats.length === 0) {
    await bot.sendMessage(chatId, "⚠️ Belum ada chat yang terdaftar.");
    return;
  }

  const statusMsg = await bot.sendMessage(chatId, `📡 Memulai forward ke *${chats.length}* chat...`, { parse_mode: "Markdown" });

  let success = 0;
  let failed = 0;

  for (const chat of chats) {
    try {
      await bot.forwardMessage(chat.chatId, chatId, replyTo.message_id);
      success++;
      await delay(100);
    } catch (err: any) {
      failed++;
      const errCode = err?.response?.body?.error_code;
      if (errCode === 403 || errCode === 400) {
        await markChatInactive(chat.chatId);
      }
      logger.warn({ chatId: chat.chatId, err: err?.message }, "Forward gagal ke chat");
    }
  }

  const summary = `
✅ *Forward Selesai!*

📤 Total: *${chats.length}* chat
✅ Berhasil: *${success}*
❌ Gagal: *${failed}*
  `.trim();

  await bot.editMessageText(summary, { chat_id: chatId, message_id: statusMsg.message_id, parse_mode: "Markdown" });
}

// =====================================
// OWNER STATS
// =====================================

export async function handleOwnerStats(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const chats = await getAllChats();
  const players = await getAllPlayers();
  const privateChats = chats.filter(c => c.chatType === "private").length;
  const groupChats = chats.filter(c => c.chatType === "group" || c.chatType === "supergroup").length;
  const channels = chats.filter(c => c.chatType === "channel").length;

  const currentEvent = getCurrentEvent();
  const manualId = getManualEventId();
  const manualEndsAt = getManualEventEndsAt();

  const text = `
👑 *PANEL OWNER*

📊 *Statistik Chat Terdaftar:*
👤 Private (user): *${privateChats}*
👥 Grup: *${groupChats}*
📢 Channel: *${channels}*
📱 Total aktif: *${chats.length}*
🎮 Total pemain: *${players.length}*

🎉 *Event Aktif:* ${currentEvent.emoji} *${currentEvent.name}*
${manualId ? `⚙️ Mode: *Manual* (set owner)` : `⚙️ Mode: *Otomatis*`}
${manualEndsAt ? `⏰ Berakhir: *${manualEndsAt.toLocaleString("id-ID")}*` : ""}

⚡ *Command Owner:*
\`/broadcast [pesan]\` — Kirim ke semua chat
\`/forward\` — Reply pesan → forward ke semua
\`/ownerstats\` — Statistik ini
\`/setevent [id]\` — Set event manual
\`/clearevent\` — Hapus event manual
\`/listevents\` — Daftar semua event
\`/bebaskan [nama]\` — Bebaskan pemain dari penjara
\`/resetcd [nama]\` — Reset semua cooldown pemain
  `.trim();

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

// =====================================
// LIST EVENTS
// =====================================

export async function handleListEvents(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const currentEvent = getCurrentEvent();
  const manualId = getManualEventId();

  let text = `📋 *DAFTAR SEMUA EVENT*\n\n`;
  text += `Event aktif sekarang: ${currentEvent.emoji} *${currentEvent.name}*\n`;
  text += manualId ? `_(Set manual oleh owner)_\n\n` : `_(Rotasi otomatis)_\n\n`;

  for (const ev of EVENTS) {
    const isActive = currentEvent.id === ev.id;
    text += `${isActive ? "▶️" : "•"} \`${ev.id}\` — ${ev.emoji} *${ev.name}*\n`;
    text += `  _${ev.description}_\n`;
    if (ev.bankCorruption) text += `  ⚠️ Bank dibekukan!\n`;
    text += "\n";
  }

  text += `Gunakan: \`/setevent [id]\` untuk set event\nContoh: \`/setevent bank_corruption\``;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

// =====================================
// SET EVENT (manual override)
// =====================================

export async function handleSetEvent(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  args: string[],
  onBankCorruptionStart: () => Promise<void>,
  onBankCorruptionEnd: () => Promise<void>
) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const eventId = args[0]?.toLowerCase().trim();
  if (!eventId) {
    await bot.sendMessage(
      chatId,
      `❌ Masukkan ID event!\n\nContoh: \`/setevent bank_corruption\`\n\nGunakan \`/listevents\` untuk daftar semua event.`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  const event = getEventById(eventId);
  if (!event) {
    await bot.sendMessage(chatId, `❌ Event \`${eventId}\` tidak ditemukan!\n\nGunakan \`/listevents\` untuk daftar event yang tersedia.`, { parse_mode: "Markdown" });
    return;
  }

  const previousEvent = getCurrentEvent();
  const wasBankCorruption = previousEvent.bankCorruption;

  // Parse optional duration (in minutes)
  const durationMinutes = args[1] ? parseInt(args[1]) : null;
  const durationSeconds = durationMinutes && !isNaN(durationMinutes) && durationMinutes > 0
    ? durationMinutes * 60
    : undefined;

  setManualEvent(eventId, durationSeconds);
  logger.warn({ eventId, durationSeconds, prevEvent: previousEvent.id }, "[OWNER] Event set manually");

  // Handle bank corruption transition
  if (event.bankCorruption && !wasBankCorruption) {
    await bot.sendMessage(chatId, `⏳ Memulai event *${event.name}*...\nMengosongkan semua dana bank ke cash...`, { parse_mode: "Markdown" });
    await onBankCorruptionStart();
  } else if (!event.bankCorruption && wasBankCorruption) {
    await bot.sendMessage(chatId, `⏳ Mengakhiri event *Bank Korupsi*...\nMengembalikan 50% cash ke bank...`, { parse_mode: "Markdown" });
    await onBankCorruptionEnd();
  }

  const durationText = durationSeconds
    ? `\n⏰ Berlaku selama: *${durationMinutes} menit*`
    : `\n⏰ Berlaku: *sampai diganti/dibersihkan*`;

  await bot.sendMessage(
    chatId,
    `✅ *Event berhasil diubah!*\n\n${event.emoji} *${event.name}*\n_${event.description}_${durationText}\n${event.bankCorruption ? "\n⚠️ *Bank telah dibekukan & dana dikembalikan ke cash!*" : ""}`,
    { parse_mode: "Markdown" }
  );
}

// =====================================
// CLEAR EVENT (remove manual override)
// =====================================

export async function handleClearEvent(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  onBankCorruptionEnd: () => Promise<void>
) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const currentEvent = getCurrentEvent();
  const wasBankCorruption = currentEvent.bankCorruption;

  clearManualEvent();
  logger.warn({ prevEvent: currentEvent.id }, "[OWNER] Manual event cleared");

  if (wasBankCorruption) {
    await bot.sendMessage(chatId, `⏳ Mengakhiri event *Bank Korupsi*...\nMengembalikan 50% cash ke bank...`, { parse_mode: "Markdown" });
    await onBankCorruptionEnd();
  }

  await bot.sendMessage(
    chatId,
    `✅ Event manual dihapus!\n\nBot kembali ke rotasi event otomatis.\n${wasBankCorruption ? "⚠️ *50% cash semua pemain telah dikembalikan ke bank!*" : ""}`,
    { parse_mode: "Markdown" }
  );
}

// =====================================
// BEBASKAN (free from jail)
// =====================================

export async function handleBebaskan(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const name = args.join(" ").trim();
  if (!name) {
    await bot.sendMessage(chatId, "❌ Masukkan nama karakter!\n\nContoh: `/bebaskan NamaKarakter`", { parse_mode: "Markdown" });
    return;
  }

  const player = await freeFromJail(name);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Karakter *${name}* tidak ditemukan!`, { parse_mode: "Markdown" });
    return;
  }

  logger.info({ characterName: player.characterName, telegramId: player.telegramId }, "[OWNER] Player freed from jail");

  await bot.sendMessage(
    chatId,
    `✅ *${player.characterName}* berhasil dibebaskan dari penjara!`,
    { parse_mode: "Markdown" }
  );

  try {
    await bot.sendMessage(
      player.telegramId,
      `🕊️ *KAMU DIBEBASKAN!*\n\nOwner bot telah membebaskanmu dari penjara!\nSelamat bermain kembali! 🎮`,
      { parse_mode: "Markdown" }
    );
  } catch {}
}

// =====================================
// RESET COOLDOWN
// =====================================

export async function handleResetCooldown(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const name = args.join(" ").trim();
  if (!name) {
    await bot.sendMessage(chatId, "❌ Masukkan nama karakter!\n\nContoh: `/resetcd NamaKarakter`", { parse_mode: "Markdown" });
    return;
  }

  const player = await resetAllCooldowns(name);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Karakter *${name}* tidak ditemukan!`, { parse_mode: "Markdown" });
    return;
  }

  logger.info({ characterName: player.characterName, telegramId: player.telegramId }, "[OWNER] All cooldowns reset for player");

  await bot.sendMessage(
    chatId,
    `✅ Semua cooldown *${player.characterName}* telah direset!\n\n⏰ Kerja, rampok, duel, heist, skill, dan daily login siap digunakan.`,
    { parse_mode: "Markdown" }
  );

  try {
    await bot.sendMessage(
      player.telegramId,
      `⚡ *COOLDOWN DIRESET!*\n\nOwner bot telah mereset semua cooldown-mu!\nSemua aksi siap digunakan kembali. 🎮`,
      { parse_mode: "Markdown" }
    );
  } catch {}
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
