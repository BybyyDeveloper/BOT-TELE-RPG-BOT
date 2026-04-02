import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, getRichestPlayer } from "../db.js";
import { getCurrentEvent } from "../events.js";

function checkBankCorruption(): boolean {
  return getCurrentEvent().bankCorruption === true;
}

function checkBountyHunter(): boolean {
  return getCurrentEvent().bountyHunter === true;
}

export async function handleBank(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  if (checkBankCorruption()) {
    await bot.sendMessage(
      chatId,
      `🏛️💸 *BANK SEDANG DIKORUPSI!*\n\n⚠️ Event *Korupsi Bank* sedang berlangsung!\nBank tidak dapat digunakan sementara.\n\n💰 Semua dana bankmu telah dikembalikan ke cash.\nSaat event berakhir, 50% cash akan otomatis masuk bank kembali.\n\n📊 Cash kamu saat ini: *${player.cash.toLocaleString()} Emas*`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // Show bounty warning if player is the richest
  let bountyWarning = "";
  if (checkBountyHunter()) {
    const richest = await getRichestPlayer();
    if (richest && richest.telegramId === telegramId) {
      bountyWarning = `\n\n🎯 *KAMU ADALAH TARGET BOUNTY!*\n⚠️ Kamu tidak bisa deposit selama event *Perburuan Hadiah* berlangsung!\nKamu juga selalu bisa dirampok siapa saja!`;
    }
  }

  const text = `
🏦 *BANK KERAJAAN*

Selamat datang, *${player.characterName}*!

💰 Cash: *${player.cash.toLocaleString()} Emas*
🏦 Saldo Bank: *${player.bankBalance.toLocaleString()} Emas*
💎 Total Aset: *${(player.cash + player.bankBalance).toLocaleString()} Emas*

Perintah Bank:
• \`/deposit [jumlah]\` - Simpan uang ke bank
• \`/tarik [jumlah]\` - Ambil uang dari bank
• \`/transfer NamaKarakter [jumlah]\` - Transfer ke pemain lain

💡 *Tips:* Uang di bank AMAN dari perampokan!${bountyWarning}
  `;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

export async function handleDeposit(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (checkBankCorruption()) {
    await bot.sendMessage(chatId, `🏛️💸 *BANK DIKORUPSI!*\n\nDeposit tidak tersedia selama event *Korupsi Bank* berlangsung!`, { parse_mode: "Markdown" });
    return;
  }

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!`);
    return;
  }

  // Bounty Hunter: richest player cannot deposit
  if (checkBountyHunter()) {
    const richest = await getRichestPlayer();
    if (richest && richest.telegramId === telegramId) {
      await bot.sendMessage(
        chatId,
        `🎯 *KAMU ADALAH TARGET BOUNTY!*\n\n⚠️ Selama event *Perburuan Hadiah* berlangsung, kamu sebagai pemain TERKAYA tidak bisa deposit ke bank!\n\n💰 Cash kamu: *${player.cash.toLocaleString()} Emas*\n🏦 Saldo Bank: *${player.bankBalance.toLocaleString()} Emas*\n\n_Semua pemain bisa merampokmu dengan loot lebih besar!_ 🏹`,
        { parse_mode: "Markdown" }
      );
      return;
    }
  }

  if (!args[0]) {
    await bot.sendMessage(chatId, `❌ Masukkan jumlah!\n\nContoh: \`/deposit 500\``, { parse_mode: "Markdown" });
    return;
  }

  const rawAmount = args[0].toLowerCase();
  let amount: number;
  if (rawAmount === "all" || rawAmount === "semua") {
    amount = player.cash;
  } else {
    amount = parseInt(rawAmount);
  }

  if (isNaN(amount) || amount <= 0) {
    await bot.sendMessage(chatId, `❌ Jumlah tidak valid!`);
    return;
  }

  if (amount > player.cash) {
    await bot.sendMessage(chatId, `❌ Cash tidak cukup!\n\nCash kamu: *${player.cash.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }

  await updatePlayer(telegramId, {
    cash: player.cash - amount,
    bankBalance: player.bankBalance + amount,
  });

  await addTransaction(player.id, "deposit", -amount, `Deposit ke bank`);

  await bot.sendMessage(
    chatId,
    `🏦 *DEPOSIT BERHASIL!*\n\n💰 Disetor: *${amount.toLocaleString()} Emas*\n🏦 Saldo Bank: *${(player.bankBalance + amount).toLocaleString()} Emas*\n💼 Cash Sisa: *${(player.cash - amount).toLocaleString()} Emas*`,
    { parse_mode: "Markdown" }
  );
}

export async function handleWithdraw(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (checkBankCorruption()) {
    await bot.sendMessage(chatId, `🏛️💸 *BANK DIKORUPSI!*\n\nPenarikan tidak tersedia selama event *Korupsi Bank* berlangsung!`, { parse_mode: "Markdown" });
    return;
  }

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!`);
    return;
  }

  if (!args[0]) {
    await bot.sendMessage(chatId, `❌ Masukkan jumlah!\n\nContoh: \`/tarik 500\``, { parse_mode: "Markdown" });
    return;
  }

  const rawAmount = args[0].toLowerCase();
  let amount: number;
  if (rawAmount === "all" || rawAmount === "semua") {
    amount = player.bankBalance;
  } else {
    amount = parseInt(rawAmount);
  }

  if (isNaN(amount) || amount <= 0) {
    await bot.sendMessage(chatId, `❌ Jumlah tidak valid!`);
    return;
  }

  if (amount > player.bankBalance) {
    await bot.sendMessage(chatId, `❌ Saldo bank tidak cukup!\n\nSaldo Bank: *${player.bankBalance.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }

  await updatePlayer(telegramId, {
    cash: player.cash + amount,
    bankBalance: player.bankBalance - amount,
  });

  await addTransaction(player.id, "withdraw", amount, `Tarik dari bank`);

  await bot.sendMessage(
    chatId,
    `💰 *PENARIKAN BERHASIL!*\n\n💰 Diambil: *${amount.toLocaleString()} Emas*\n🏦 Saldo Bank: *${(player.bankBalance - amount).toLocaleString()} Emas*\n💼 Cash: *${(player.cash + amount).toLocaleString()} Emas*`,
    { parse_mode: "Markdown" }
  );
}

export async function handleTransfer(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  if (checkBankCorruption()) {
    await bot.sendMessage(chatId, `🏛️💸 *BANK DIKORUPSI!*\n\nTransfer tidak tersedia selama event *Korupsi Bank* berlangsung!`, { parse_mode: "Markdown" });
    return;
  }

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!`);
    return;
  }

  if (args.length < 2) {
    await bot.sendMessage(chatId, `❌ Format salah!\n\nContoh: \`/transfer NamaKarakter 500\``, { parse_mode: "Markdown" });
    return;
  }

  const targetName = args[0]!;
  const amount = parseInt(args[1]!);

  if (isNaN(amount) || amount <= 0) {
    await bot.sendMessage(chatId, `❌ Jumlah tidak valid!`);
    return;
  }

  if (amount > player.cash) {
    await bot.sendMessage(chatId, `❌ Cash tidak cukup!\n\nCash kamu: *${player.cash.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }

  const { db, playersTable } = await import("@workspace/db");
  const { ilike } = await import("drizzle-orm");

  const targetResult = await db
    .select()
    .from(playersTable)
    .where(ilike(playersTable.characterName, targetName))
    .limit(1);

  const target = targetResult[0];
  if (!target) {
    await bot.sendMessage(chatId, `❌ Karakter *${targetName}* tidak ditemukan!`, { parse_mode: "Markdown" });
    return;
  }

  if (target.telegramId === telegramId) {
    await bot.sendMessage(chatId, `❌ Tidak bisa transfer ke diri sendiri!`);
    return;
  }

  await updatePlayer(telegramId, { cash: player.cash - amount });
  await updatePlayer(target.telegramId, { cash: target.cash + amount });

  await addTransaction(player.id, "transfer_out", -amount, `Transfer ke ${target.characterName}`);
  await addTransaction(target.id, "transfer_in", amount, `Transfer dari ${player.characterName}`);

  await bot.sendMessage(
    chatId,
    `💸 *TRANSFER BERHASIL!*\n\n➡️ Ke: *${target.characterName}*\n💰 Jumlah: *${amount.toLocaleString()} Emas*\n💼 Cash Sisa: *${(player.cash - amount).toLocaleString()} Emas*`,
    { parse_mode: "Markdown" }
  );

  try {
    await bot.sendMessage(
      target.telegramId,
      `💰 *KAMU MENERIMA TRANSFER!*\n\n⬅️ Dari: *${player.characterName}*\n💰 Jumlah: *+${amount.toLocaleString()} Emas*\n💼 Cash kamu: *${(target.cash + amount).toLocaleString()} Emas*`,
      { parse_mode: "Markdown" }
    );
  } catch {}
}
