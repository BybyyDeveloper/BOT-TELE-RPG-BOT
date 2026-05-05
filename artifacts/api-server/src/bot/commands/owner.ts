import TelegramBot from "node-telegram-bot-api";
import {
  getAllChats, markChatInactive, freeFromJail, resetAllCooldowns,
  flushAllBankToCash, refundCashToBank, getAllPlayers,
  giveCashToPlayer, giveCashToAllPlayers, getRichestPlayer,
  deletePlayer, setPlayerCash, reducePlayerCash,
} from "../db.js";
import { setManualEvent, clearManualEvent, getManualEventId, getManualEventEndsAt } from "../state.js";
import { EVENTS, getCurrentEvent, getEventById } from "../events.js";
import { logger } from "../../lib/logger.js";
import { spawnWorldBoss, triggerDisaster, startTreasureRain, triggerChaosSwitch, isBossAlive, isTreasureRainActive } from "../world-events.js";
import { addStatus } from "../player-status.js";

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

function delay(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }

// =====================================
// BROADCAST
// =====================================

export async function handleBroadcast(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const text = args.join(" ").trim();
  if (!text) {
    await bot.sendMessage(chatId, "❌ Masukkan pesan!\n\nContoh: `/broadcast Halo semua!`", { parse_mode: "Markdown" });
    return;
  }

  const chats = await getAllChats();
  if (chats.length === 0) { await bot.sendMessage(chatId, "⚠️ Belum ada chat yang terdaftar."); return; }

  const statusMsg = await bot.sendMessage(chatId, `📡 Memulai broadcast ke *${chats.length}* chat...`, { parse_mode: "Markdown" });
  let success = 0; let failed = 0;

  for (const chat of chats) {
    try {
      await bot.sendMessage(chat.chatId, `📢 *PENGUMUMAN*\n\n${text}`, { parse_mode: "Markdown" });
      success++;
      await delay(100);
    } catch (err: any) {
      failed++;
      const errCode = err?.response?.body?.error_code;
      if (errCode === 403 || errCode === 400) await markChatInactive(chat.chatId);
      logger.warn({ chatId: chat.chatId, err: err?.message }, "Broadcast gagal ke chat");
    }
  }

  await bot.editMessageText(`✅ *Broadcast Selesai!*\n\n📤 Total: *${chats.length}* chat\n✅ Berhasil: *${success}*\n❌ Gagal: *${failed}*`, { chat_id: chatId, message_id: statusMsg.message_id, parse_mode: "Markdown" });
}

// =====================================
// FORWARD
// =====================================

export async function handleForward(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const replyTo = msg.reply_to_message;
  if (!replyTo) {
    await bot.sendMessage(chatId, "❌ Reply ke pesan yang ingin di-forward!\n\nCaranya: reply ke pesan lalu ketik `/forward`", { parse_mode: "Markdown" });
    return;
  }

  const chats = await getAllChats();
  if (chats.length === 0) { await bot.sendMessage(chatId, "⚠️ Belum ada chat yang terdaftar."); return; }

  const statusMsg = await bot.sendMessage(chatId, `📡 Memulai forward ke *${chats.length}* chat...`, { parse_mode: "Markdown" });
  let success = 0; let failed = 0;

  for (const chat of chats) {
    try {
      await bot.forwardMessage(chat.chatId, chatId, replyTo.message_id);
      success++;
      await delay(100);
    } catch (err: any) {
      failed++;
      const errCode = err?.response?.body?.error_code;
      if (errCode === 403 || errCode === 400) await markChatInactive(chat.chatId);
      logger.warn({ chatId: chat.chatId, err: err?.message }, "Forward gagal ke chat");
    }
  }

  await bot.editMessageText(`✅ *Forward Selesai!*\n\n📤 Total: *${chats.length}* chat\n✅ Berhasil: *${success}*\n❌ Gagal: *${failed}*`, { chat_id: chatId, message_id: statusMsg.message_id, parse_mode: "Markdown" });
}

// =====================================
// OWNER STATS
// =====================================

export async function handleOwnerStats(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const chats = await getAllChats();
  const players = await getAllPlayers();
  const richest = await getRichestPlayer();
  const currentEvent = getCurrentEvent();
  const manualId = getManualEventId();
  const manualEndsAt = getManualEventEndsAt();
  const totalWealth = players.reduce((sum, p) => sum + p.cash + p.bankBalance, 0);

  const text = [
    `👑 *PANEL OWNER*`,
    ``,
    `📊 *Statistik:*`,
    `📱 Total chat aktif: *${chats.length}*`,
    `🎮 Total pemain: *${players.length}*`,
    `💰 Total kekayaan: *${totalWealth.toLocaleString()} Emas*`,
    richest ? `🏆 Terkaya: *${richest.characterName}* (${(richest.cash + richest.bankBalance).toLocaleString()} Emas)` : "",
    ``,
    `🎉 *Event Aktif:* ${currentEvent.emoji} *${currentEvent.name}*`,
    manualId ? `⚙️ Mode: *Manual* (set owner)` : `⚙️ Mode: *Otomatis*`,
    manualEndsAt ? `⏰ Berakhir: *${manualEndsAt.toLocaleString("id-ID")}*` : "",
    `🌍 World Boss: *${isBossAlive() ? "AKTIF ⚔️" : "Tidak ada"}*`,
    `🎁 Hujan Harta: *${isTreasureRainActive() ? "AKTIF 🌧️" : "Tidak ada"}*`,
    ``,
    `💡 Gunakan /owner untuk panel inline lengkap`,
  ].filter(l => l !== "").join("\n");

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

// =====================================
// LIST EVENTS
// =====================================

export async function handleListEvents(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const currentEvent = getCurrentEvent();
  const manualId = getManualEventId();

  let text = `📋 *DAFTAR SEMUA EVENT*\n\nEvent aktif: ${currentEvent.emoji} *${currentEvent.name}*\n`;
  text += manualId ? `_(Set manual oleh owner)_\n\n` : `_(Rotasi otomatis)_\n\n`;

  for (const ev of EVENTS) {
    const isActive = currentEvent.id === ev.id;
    const tags: string[] = [];
    if (ev.bankCorruption) tags.push("🏛️ Bank beku");
    if (ev.bountyHunter) tags.push("🎯 Bounty");
    if (ev.chaosSwitch) tags.push("🌀 Chaos");
    if (ev.kingForADay) tags.push("👑 King");
    if (ev.ghostMode) tags.push("👻 Ghost");
    if (ev.revengeMode) tags.push("🔥 Revenge");
    if (ev.crimeMultiplier) tags.push(`🌑 Crime ×${ev.crimeMultiplier}`);
    if (ev.cooldownReduction) tags.push(`⏸️ CD -${Math.round(ev.cooldownReduction * 100)}%`);
    if (ev.doubleOrNothing) tags.push("🎲 DoubleOrNothing");
    if (ev.blackMarket) tags.push("🕵️ BlackMarket");
    if (!tags.length) tags.push("🔄 Auto-rotasi");

    text += `${isActive ? "▶️" : "•"} \`${ev.id}\` — ${ev.emoji} *${ev.name}*\n`;
    text += `  _${ev.description}_\n`;
    text += `  [${tags.join(", ")}]\n\n`;
  }

  text += `Gunakan: \`/setevent [id] [menit?]\` untuk set event`;
  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

// =====================================
// SET EVENT
// =====================================

export async function handleSetEvent(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  args: string[],
  onBankCorruptionStart: () => Promise<void>,
  onBankCorruptionEnd: () => Promise<void>,
) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const eventId = args[0]?.toLowerCase().trim();
  if (!eventId) {
    await bot.sendMessage(chatId, `❌ Masukkan ID event!\n\nContoh: \`/setevent blood_moon\`\n\nGunakan \`/listevents\` untuk daftar semua event.`, { parse_mode: "Markdown" });
    return;
  }

  const event = getEventById(eventId);
  if (!event) {
    await bot.sendMessage(chatId, `❌ Event \`${eventId}\` tidak ditemukan!\n\nGunakan \`/listevents\` untuk daftar event.`, { parse_mode: "Markdown" });
    return;
  }

  const previousEvent = getCurrentEvent();
  const wasBankCorruption = previousEvent.bankCorruption;
  const durationMinutes = args[1] ? parseInt(args[1]) : null;
  const durationSeconds = durationMinutes && !isNaN(durationMinutes) && durationMinutes > 0 ? durationMinutes * 60 : undefined;

  setManualEvent(eventId, durationSeconds);
  logger.warn({ eventId, durationSeconds, prevEvent: previousEvent.id }, "[OWNER] Event set manually");

  if (event.bankCorruption && !wasBankCorruption) {
    await bot.sendMessage(chatId, `⏳ Memulai event *${event.name}*...\nMengosongkan semua dana bank ke cash...`, { parse_mode: "Markdown" });
    await onBankCorruptionStart();
  } else if (!event.bankCorruption && wasBankCorruption) {
    await bot.sendMessage(chatId, `⏳ Mengakhiri event *Bank Korupsi*...\nMengembalikan 50% cash ke bank...`, { parse_mode: "Markdown" });
    await onBankCorruptionEnd();
  }

  let kingInfo = "";
  if (event.kingForADay) {
    const richest = await getRichestPlayer();
    if (richest) {
      addStatus(richest.telegramId, "king", 24 * 60 * 60_000);
      kingInfo = `\n\n👑 *Raja Sehari:* ${richest.characterName}\n💰 Total aset: ${(richest.cash + richest.bankBalance).toLocaleString()} Emas\n✨ Buff King aktif 24 jam!`;
      try { await bot.sendMessage(richest.telegramId, `👑 *KAMU MENJADI RAJA SEHARI!*\n\nOwner bot menobatkanmu sebagai Raja!\n✨ Kamu mendapat buff *Raja Sehari* selama 24 jam:\n• +30% semua reward\n• +10% peluang sukses\n\nManfaatkan sebaik-baiknya!`, { parse_mode: "Markdown" }); } catch {}
    }
  }

  let bountyInfo = "";
  if (event.bountyHunter) {
    const richest = await getRichestPlayer();
    if (richest) bountyInfo = `\n\n🎯 *Target Bounty:* ${richest.characterName}\n💰 Total aset: ${(richest.cash + richest.bankBalance).toLocaleString()} Emas`;
  }

  const durationText = durationSeconds ? `\n⏰ Berlaku selama: *${durationMinutes} menit*` : `\n⏰ Berlaku: *sampai diganti/dibersihkan*`;

  await bot.sendMessage(chatId, `✅ *Event berhasil diubah!*\n\n${event.emoji} *${event.name}*\n_${event.description}_${durationText}${bountyInfo}${kingInfo}${event.bankCorruption ? "\n\n⚠️ *Bank telah dibekukan & dana dikembalikan ke cash!*" : ""}`, { parse_mode: "Markdown" });
}

// =====================================
// CLEAR EVENT
// =====================================

export async function handleClearEvent(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  onBankCorruptionEnd: () => Promise<void>,
) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const currentEvent = getCurrentEvent();
  const wasBankCorruption = currentEvent.bankCorruption;
  clearManualEvent();
  logger.warn({ prevEvent: currentEvent.id }, "[OWNER] Manual event cleared");

  if (wasBankCorruption) {
    await bot.sendMessage(chatId, `⏳ Mengakhiri event *Bank Korupsi*...\nMengembalikan 50% cash ke bank...`, { parse_mode: "Markdown" });
    await onBankCorruptionEnd();
  }

  await bot.sendMessage(chatId, `✅ Event manual dihapus!\n\nBot kembali ke rotasi event otomatis.\n${wasBankCorruption ? "⚠️ *50% cash semua pemain telah dikembalikan ke bank!*" : ""}`, { parse_mode: "Markdown" });
}

// =====================================
// BEBASKAN (free from jail)
// =====================================

export async function handleBebaskan(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const name = args.join(" ").trim();
  if (!name) { await bot.sendMessage(chatId, "❌ Masukkan nama karakter!\n\nContoh: `/bebaskan NamaKarakter`", { parse_mode: "Markdown" }); return; }

  const player = await freeFromJail(name);
  if (!player) { await bot.sendMessage(chatId, `❌ Karakter *${name}* tidak ditemukan!`, { parse_mode: "Markdown" }); return; }

  await bot.sendMessage(chatId, `✅ *${player.characterName}* berhasil dibebaskan dari penjara!`, { parse_mode: "Markdown" });
  try { await bot.sendMessage(player.telegramId, `🕊️ *KAMU DIBEBASKAN!*\n\nOwner bot telah membebaskanmu dari penjara!\nSelamat bermain kembali! 🎮`, { parse_mode: "Markdown" }); } catch {}
}

// =====================================
// RESET COOLDOWN
// =====================================

export async function handleResetCooldown(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const name = args.join(" ").trim();
  if (!name) { await bot.sendMessage(chatId, "❌ Masukkan nama karakter!\n\nContoh: `/resetcd NamaKarakter`", { parse_mode: "Markdown" }); return; }

  const player = await resetAllCooldowns(name);
  if (!player) { await bot.sendMessage(chatId, `❌ Karakter *${name}* tidak ditemukan!`, { parse_mode: "Markdown" }); return; }

  await bot.sendMessage(chatId, `✅ Semua cooldown *${player.characterName}* telah direset!`, { parse_mode: "Markdown" });
  try { await bot.sendMessage(player.telegramId, `⚡ *COOLDOWN DIRESET!*\n\nOwner bot telah mereset semua cooldown-mu!\nSemua aksi siap digunakan kembali. 🎮`, { parse_mode: "Markdown" }); } catch {}
}

// =====================================
// BAGI CASH
// =====================================

export async function handleBagiCash(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  if (args.length === 0) {
    await bot.sendMessage(chatId, `❌ Format salah!\n\n*Untuk semua:*\n\`/bagicash [jumlah]\`\n\n*Untuk 1 pemain:*\n\`/bagicash [nama] [jumlah]\``, { parse_mode: "Markdown" });
    return;
  }

  const firstArgNum = parseInt(args[0]!);
  const isAllMode = !isNaN(firstArgNum) && firstArgNum > 0;

  if (isAllMode) {
    const amount = firstArgNum;
    const statusMsg = await bot.sendMessage(chatId, `💸 Membagikan *${amount.toLocaleString()} Emas* ke semua pemain...`, { parse_mode: "Markdown" });
    const { count, totalGiven } = await giveCashToAllPlayers(amount);
    if (count === 0) { await bot.editMessageText("⚠️ Belum ada pemain!", { chat_id: chatId, message_id: statusMsg.message_id }); return; }
    logger.warn({ amount, count, totalGiven }, "[OWNER] bagicash to all players");
    const chats = await getAllChats();
    for (const chat of chats) { try { await bot.sendMessage(chat.chatId, `🎁 *OWNER MEMBAGI-BAGIKAN EMAS!*\n\n💰 Setiap pemain mendapat: *+${amount.toLocaleString()} Emas*\n🎮 Total pemain: *${count}*\n\n_Cek cash kamu dengan /profil_ 💼`, { parse_mode: "Markdown" }); await delay(150); } catch {} }
    await bot.editMessageText(`✅ *Bagi Cash Selesai!*\n\n💰 Per pemain: *${amount.toLocaleString()} Emas*\n🎮 Pemain: *${count}*\n💎 Total: *${totalGiven.toLocaleString()} Emas*`, { chat_id: chatId, message_id: statusMsg.message_id, parse_mode: "Markdown" });
  } else {
    if (args.length < 2) { await bot.sendMessage(chatId, `❌ Format salah!\n\nContoh: \`/bagicash NamaKarakter 1000\``, { parse_mode: "Markdown" }); return; }
    const characterName = args.slice(0, -1).join(" ").trim();
    const amount = parseInt(args[args.length - 1]!);
    if (isNaN(amount) || amount <= 0) { await bot.sendMessage(chatId, `❌ Jumlah tidak valid!`); return; }
    const player = await giveCashToPlayer(characterName, amount);
    if (!player) { await bot.sendMessage(chatId, `❌ Karakter *${characterName}* tidak ditemukan!`, { parse_mode: "Markdown" }); return; }
    logger.warn({ characterName: player.characterName, telegramId: player.telegramId, amount }, "[OWNER] bagicash to specific player");
    await bot.sendMessage(chatId, `✅ *Cash berhasil diberikan!*\n\n🎮 Pemain: *${player.characterName}*\n💰 Jumlah: *+${amount.toLocaleString()} Emas*\n💼 Cash sekarang: *${player.cash.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    try { await bot.sendMessage(player.telegramId, `🎁 *KAMU MENDAPAT HADIAH!*\n\nOwner bot memberimu *+${amount.toLocaleString()} Emas*!\n\n💼 Cash kamu sekarang: *${player.cash.toLocaleString()} Emas*`, { parse_mode: "Markdown" }); } catch {}
  }
}

// =====================================
// HAPUS KARAKTER (new)
// =====================================

export async function handleHapusKarakter(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  const name = args.join(" ").trim();
  if (!name) {
    await bot.sendMessage(chatId, "❌ Masukkan nama karakter!\n\nContoh: `/hapuskarakter NamaKarakter`\n\n⚠️ *Aksi ini tidak bisa dibatalkan!*", { parse_mode: "Markdown" });
    return;
  }

  const deleted = await deletePlayer(name);
  if (!deleted) { await bot.sendMessage(chatId, `❌ Karakter *${name}* tidak ditemukan!`, { parse_mode: "Markdown" }); return; }

  logger.warn({ characterName: deleted.characterName, telegramId: deleted.telegramId }, "[OWNER] Character deleted");
  await bot.sendMessage(chatId, `✅ *Karakter berhasil dihapus!*\n\n🎮 Nama: *${deleted.characterName}*\n👤 Telegram ID: \`${deleted.telegramId}\`\n\n_Semua data & transaksi telah dihapus._`, { parse_mode: "Markdown" });
}

// =====================================
// SET CASH (new)
// =====================================

export async function handleSetCash(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  if (args.length < 2) {
    await bot.sendMessage(chatId, "❌ Format salah!\n\nContoh: `/setcash NamaKarakter 5000`", { parse_mode: "Markdown" });
    return;
  }

  const characterName = args.slice(0, -1).join(" ").trim();
  const amount = parseInt(args[args.length - 1]!);

  if (isNaN(amount) || amount < 0) { await bot.sendMessage(chatId, `❌ Jumlah tidak valid! Minimal 0.`); return; }

  const player = await setPlayerCash(characterName, amount);
  if (!player) { await bot.sendMessage(chatId, `❌ Karakter *${characterName}* tidak ditemukan!`, { parse_mode: "Markdown" }); return; }

  logger.warn({ characterName: player.characterName, telegramId: player.telegramId, newCash: amount }, "[OWNER] Set cash");
  await bot.sendMessage(chatId, `✅ *Cash berhasil diset!*\n\n🎮 Pemain: *${player.characterName}*\n💰 Cash baru: *${amount.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
  try {
    await bot.sendMessage(player.telegramId, `💰 *CASH KAMU TELAH DIUPDATE!*\n\nOwner bot mengubah cash kamu menjadi: *${amount.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
  } catch {}
}

// =====================================
// KURANGI CASH (new)
// =====================================

export async function handleKurangiCash(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  if (args.length < 2) {
    await bot.sendMessage(chatId, "❌ Format salah!\n\nContoh: `/kurangicash NamaKarakter 1000`\n\n_Cash tidak bisa kurang dari 0._", { parse_mode: "Markdown" });
    return;
  }

  const characterName = args.slice(0, -1).join(" ").trim();
  const amount = parseInt(args[args.length - 1]!);

  if (isNaN(amount) || amount <= 0) { await bot.sendMessage(chatId, `❌ Jumlah tidak valid! Harus lebih dari 0.`); return; }

  const player = await reducePlayerCash(characterName, amount);
  if (!player) { await bot.sendMessage(chatId, `❌ Karakter *${characterName}* tidak ditemukan!`, { parse_mode: "Markdown" }); return; }

  logger.warn({ characterName: player.characterName, telegramId: player.telegramId, reduced: amount, newCash: player.cash }, "[OWNER] Reduced cash");
  await bot.sendMessage(chatId, `✅ *Cash berhasil dikurangi!*\n\n🎮 Pemain: *${player.characterName}*\n📉 Dikurangi: *${amount.toLocaleString()} Emas*\n💰 Cash sekarang: *${player.cash.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
  try {
    await bot.sendMessage(player.telegramId, `📉 *CASH KAMU DIKURANGI!*\n\nOwner bot mengurangi cash kamu sebesar: *${amount.toLocaleString()} Emas*\n💼 Cash sekarang: *${player.cash.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
  } catch {}
}

// =====================================
// WORLD BOSS
// =====================================

export async function handleWorldBoss(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  if (isBossAlive()) { await bot.sendMessage(chatId, "⚠️ World Boss sedang aktif! Tunggu sampai boss mati atau waktu habis."); return; }

  const durationMinutes = args[0] ? parseInt(args[0]) : 30;
  if (isNaN(durationMinutes) || durationMinutes < 1 || durationMinutes > 120) {
    await bot.sendMessage(chatId, "❌ Durasi tidak valid! Gunakan 1-120 menit.\n\nContoh: `/worldboss 30`", { parse_mode: "Markdown" });
    return;
  }

  await bot.sendMessage(chatId, `⚔️ Memunculkan World Boss dengan durasi *${durationMinutes} menit*...`, { parse_mode: "Markdown" });
  await spawnWorldBoss(bot, durationMinutes);
  logger.warn({ durationMinutes }, "[OWNER] World boss spawned");
}

// =====================================
// DISASTER
// =====================================

export async function handleDisaster(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  await bot.sendMessage(chatId, "🌋 Memulai event Bencana Alam...");
  await triggerDisaster(bot);
  logger.warn("[OWNER] Disaster triggered");
}

// =====================================
// TREASURE RAIN
// =====================================

export async function handleTreasureRain(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  if (isTreasureRainActive()) { await bot.sendMessage(chatId, "⚠️ Hujan Harta sudah aktif!"); return; }

  const durationMinutes = args[0] ? parseInt(args[0]) : 10;
  if (isNaN(durationMinutes) || durationMinutes < 1 || durationMinutes > 60) {
    await bot.sendMessage(chatId, "❌ Durasi tidak valid! Gunakan 1-60 menit.\n\nContoh: `/treasurerain 10`", { parse_mode: "Markdown" });
    return;
  }

  await bot.sendMessage(chatId, `🎁 Memulai Hujan Harta selama *${durationMinutes} menit*...`, { parse_mode: "Markdown" });
  await startTreasureRain(bot, durationMinutes);
  logger.warn({ durationMinutes }, "[OWNER] Treasure rain started");
}

// =====================================
// CHAOS SWITCH
// =====================================

export async function handleOwnerChaosSwitch(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;
  if (!isOwner(telegramId)) { await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot."); return; }

  await bot.sendMessage(chatId, "🌀 Memulai Chaos Switch...");
  const { pairs } = await triggerChaosSwitch(bot);
  await bot.sendMessage(chatId, `✅ Chaos Switch selesai! *${pairs}* pasangan pemain bertukar cash.`, { parse_mode: "Markdown" });
  logger.warn({ pairs }, "[OWNER] Chaos switch executed");
}
