import TelegramBot from "node-telegram-bot-api";
import { getAllChats, markChatInactive } from "../db.js";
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
  const failedChats: number[] = [];

  for (const chat of chats) {
    try {
      await bot.sendMessage(chat.chatId, `📢 *PENGUMUMAN*\n\n${text}`, { parse_mode: "Markdown" });
      success++;
      await delay(100);
    } catch (err: any) {
      failed++;
      failedChats.push(chat.chatId);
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

export async function handleOwnerStats(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (!isOwner(telegramId)) {
    await bot.sendMessage(chatId, "❌ Perintah ini hanya untuk owner bot.");
    return;
  }

  const chats = await getAllChats();
  const privateChats = chats.filter(c => c.chatType === "private").length;
  const groupChats = chats.filter(c => c.chatType === "group" || c.chatType === "supergroup").length;
  const channels = chats.filter(c => c.chatType === "channel").length;

  const text = `
👑 *PANEL OWNER*

📊 *Statistik Chat Terdaftar:*
👤 Private (user): *${privateChats}*
👥 Grup: *${groupChats}*
📢 Channel: *${channels}*
📱 Total aktif: *${chats.length}*

⚡ *Command Owner:*
/broadcast [pesan] — Kirim ke semua chat
/forward — Reply pesan → forward ke semua
/ownerstats — Statistik ini
  `.trim();

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
