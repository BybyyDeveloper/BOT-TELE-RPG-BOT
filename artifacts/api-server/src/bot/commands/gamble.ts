import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction } from "../db.js";
import { randomInt } from "../constants.js";
import { getCurrentEvent } from "../events.js";

function escapeMarkdown(text: string): string {
  return text.replace(/([_*[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

export async function handleGambleMenu(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const event = getCurrentEvent();
  const casinoBonus = event.id === "casino_night" ? `\n🎰 *Event ${escapeMarkdown(event.name)}:* kemenangan slot 2x lipat malam ini\\!` : "";

  const text = [
    "🎰 *KASINO KERAJAAN*",
    "",
    "Selamat datang di kasino\\! Pilih permainan:",
    "",
    "🪙 `/koin [taruhan]` — Lempar koin \\(50/50\\)",
    "🎲 `/dadu [taruhan]` — Lawan dadu bot",
    "🎰 `/slot [taruhan]` — Mesin slot jackpot",
    "🃏 `/tebaknomor [angka] [taruhan]` — Tebak angka 1\\-10",
    "",
    "💡 Ketik `all` untuk taruhan semua cash",
    "⚠️ Cash saja yang bisa dijudikan, bukan saldo bank\\!",
    casinoBonus,
    "",
    "✨ *Cleric:* gunakan /skill untuk 2x kemenangan judi berikutnya\\!",
  ].filter(l => l !== "").join("\n");

  await bot.sendMessage(chatId, text, { parse_mode: "MarkdownV2" });
}

export async function handleCoinFlip(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) { await bot.sendMessage(chatId, "❌ Kamu belum punya karakter\\! Gunakan /daftar dulu\\.", { parse_mode: "MarkdownV2" }); return; }

  const bet = parseBet(args[0], player.cash);
  if (!bet.valid) { await bot.sendMessage(chatId, `❌ ${escapeMarkdown(bet.error!)}`, { parse_mode: "MarkdownV2" }); return; }

  const amount = bet.amount!;
  const win = Math.random() < 0.5;

  const clericBuff = player.activeBuffType === "cleric_buff";
  let winAmount = amount;
  if (win && clericBuff) {
    winAmount = amount * 2;
    await updatePlayer(telegramId, { activeBuffType: null });
  }

  const newCash = win ? player.cash + winAmount : player.cash - amount;
  await updatePlayer(telegramId, { cash: newCash });
  await addTransaction(player.id, win ? "gamble_win" : "gamble_loss", win ? winAmount : -amount, `Lempar koin`);

  const lines = [
    "🪙 *LEMPAR KOIN*", "",
    `Taruhan: *${escapeMarkdown(amount.toLocaleString())} Emas*`,
    `Hasil: *${win ? "HEADS 👑" : "TAILS 🗡️"}*`, "",
    win
      ? `✅ *MENANG\\!* \\+${escapeMarkdown(winAmount.toLocaleString())} Emas${clericBuff ? " \\(Berkah Cleric 2x\\!\\)" : ""}`
      : `❌ *KALAH\\!* \\-${escapeMarkdown(amount.toLocaleString())} Emas`,
    `💼 Cash: *${escapeMarkdown(newCash.toLocaleString())} Emas*`,
  ];

  await bot.sendMessage(chatId, lines.join("\n"), { parse_mode: "MarkdownV2" });
}

export async function handleDice(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) { await bot.sendMessage(chatId, "❌ Kamu belum punya karakter\\!", { parse_mode: "MarkdownV2" }); return; }

  const bet = parseBet(args[0], player.cash);
  if (!bet.valid) { await bot.sendMessage(chatId, `❌ ${escapeMarkdown(bet.error!)}`, { parse_mode: "MarkdownV2" }); return; }

  const amount = bet.amount!;
  const playerRoll = randomInt(1, 6);
  const botRoll = randomInt(1, 6);
  const diceEmoji = ["", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣"];
  const win = playerRoll > botRoll;
  const draw = playerRoll === botRoll;

  const clericBuff = player.activeBuffType === "cleric_buff";
  let newCash = player.cash;
  let resultText = "";
  let txAmount = 0;

  if (draw) {
    resultText = "🤝 *SERI\\!* Taruhan dikembalikan\\.";
  } else if (win) {
    let winAmount = amount;
    if (clericBuff) { winAmount = amount * 2; await updatePlayer(telegramId, { activeBuffType: null }); }
    newCash = player.cash + winAmount;
    txAmount = winAmount;
    resultText = `✅ *MENANG\\!* \\+${escapeMarkdown(winAmount.toLocaleString())} Emas${clericBuff ? " \\(Berkah Cleric 2x\\!\\)" : ""}`;
  } else {
    newCash = player.cash - amount;
    txAmount = -amount;
    resultText = `❌ *KALAH\\!* \\-${escapeMarkdown(amount.toLocaleString())} Emas`;
  }

  if (!draw) {
    await updatePlayer(telegramId, { cash: newCash });
    await addTransaction(player.id, win ? "gamble_win" : "gamble_loss", txAmount, `Lempar dadu`);
  }

  const lines = [
    "🎲 *LEMPAR DADU*", "",
    `Taruhan: *${escapeMarkdown(amount.toLocaleString())} Emas*`, "",
    `Kamu: ${diceEmoji[playerRoll]} *${playerRoll}*`,
    `Bot:  ${diceEmoji[botRoll]} *${botRoll}*`, "",
    resultText,
    `💼 Cash: *${escapeMarkdown(newCash.toLocaleString())} Emas*`,
  ];

  await bot.sendMessage(chatId, lines.join("\n"), { parse_mode: "MarkdownV2" });
}

const SLOT_SYMBOLS = ["🍒", "🍋", "🍊", "🍇", "⭐", "💎", "7️⃣"];
const SLOT_MULTIPLIERS: Record<string, number> = {
  "💎": 20, "7️⃣": 15, "⭐": 10, "🍇": 5, "🍊": 3, "🍋": 2, "🍒": 1.5,
};

export async function handleSlot(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) { await bot.sendMessage(chatId, "❌ Kamu belum punya karakter\\!", { parse_mode: "MarkdownV2" }); return; }

  const bet = parseBet(args[0], player.cash);
  if (!bet.valid) { await bot.sendMessage(chatId, `❌ ${escapeMarkdown(bet.error!)}`, { parse_mode: "MarkdownV2" }); return; }

  const amount = bet.amount!;
  const event = getCurrentEvent();

  const reel1 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)]!;
  const reel2 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)]!;
  const reel3 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)]!;

  const jackpot = reel1 === reel2 && reel2 === reel3;
  const twoMatch = reel1 === reel2 || reel2 === reel3 || reel1 === reel3;

  const clericBuff = player.activeBuffType === "cleric_buff";
  let newCash = player.cash;
  let resultText = "";
  let txAmount = 0;
  const extraBonuses: string[] = [];

  if (jackpot) {
    let multiplier = SLOT_MULTIPLIERS[reel1] ?? 2;
    if (event.slotMultiplier > 1) { multiplier *= event.slotMultiplier; extraBonuses.push(`${event.emoji} Event ${escapeMarkdown(event.name)}: x${event.slotMultiplier}`); }
    if (clericBuff) { multiplier *= 2; extraBonuses.push("🙏 Berkah Cleric: x2"); await updatePlayer(telegramId, { activeBuffType: null }); }
    const winAmount = Math.floor(amount * multiplier);
    newCash = player.cash + winAmount;
    txAmount = winAmount;
    resultText = `🎉 *JACKPOT\\!* \\+${escapeMarkdown(winAmount.toLocaleString())} Emas \\(${multiplier}x\\)`;
  } else if (twoMatch) {
    let winAmount = Math.floor(amount * 0.5);
    if (clericBuff) { winAmount *= 2; extraBonuses.push("🙏 Berkah Cleric: x2"); await updatePlayer(telegramId, { activeBuffType: null }); }
    if (event.slotMultiplier > 1 && winAmount > 0) { winAmount = Math.floor(winAmount * event.slotMultiplier); extraBonuses.push(`${event.emoji} Event ${escapeMarkdown(event.name)}: x${event.slotMultiplier}`); }
    newCash = player.cash + winAmount;
    txAmount = winAmount;
    resultText = `✅ *DUA SAMA\\!* \\+${escapeMarkdown(winAmount.toLocaleString())} Emas`;
  } else {
    newCash = player.cash - amount;
    txAmount = -amount;
    resultText = `❌ *KALAH\\!* \\-${escapeMarkdown(amount.toLocaleString())} Emas`;
  }

  await updatePlayer(telegramId, { cash: newCash });
  await addTransaction(player.id, txAmount > 0 ? "gamble_win" : "gamble_loss", txAmount, `Slot machine`);

  const lines = [
    "🎰 *MESIN SLOT*", "",
    `Taruhan: *${escapeMarkdown(amount.toLocaleString())} Emas*`, "",
    `┌─────────────┐`,
    `│ ${reel1}  ${reel2}  ${reel3} │`,
    `└─────────────┘`, "",
    resultText,
    ...extraBonuses.map(b => `💡 ${b}`),
    `💼 Cash: *${escapeMarkdown(newCash.toLocaleString())} Emas*`,
    jackpot ? "\n_Multiplier: 💎=20x \\| 7️⃣=15x \\| ⭐=10x \\| 🍇=5x_" : "",
  ].filter(l => l !== "");

  await bot.sendMessage(chatId, lines.join("\n"), { parse_mode: "MarkdownV2" });
}

export async function handleGuessNumber(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) { await bot.sendMessage(chatId, "❌ Kamu belum punya karakter\\!", { parse_mode: "MarkdownV2" }); return; }

  if (args.length < 2) {
    await bot.sendMessage(chatId, "❓ Format: `/tebaknomor [angka 1\\-10] [taruhan]`\n\nContoh: `/tebaknomor 7 500`\n\nTebak benar \\= menang *3x* taruhan\\!", { parse_mode: "MarkdownV2" });
    return;
  }

  const guess = parseInt(args[0]!);
  if (isNaN(guess) || guess < 1 || guess > 10) { await bot.sendMessage(chatId, "❌ Tebak angka antara *1\\-10*\\!", { parse_mode: "MarkdownV2" }); return; }

  const bet = parseBet(args[1], player.cash);
  if (!bet.valid) { await bot.sendMessage(chatId, `❌ ${escapeMarkdown(bet.error!)}`, { parse_mode: "MarkdownV2" }); return; }

  const amount = bet.amount!;
  const secret = randomInt(1, 10);
  const win = guess === secret;
  const clericBuff = player.activeBuffType === "cleric_buff";

  let newCash = player.cash;
  let resultText = "";
  let txAmount = 0;

  if (win) {
    let winAmount = amount * 3;
    if (clericBuff) { winAmount *= 2; await updatePlayer(telegramId, { activeBuffType: null }); }
    newCash = player.cash + winAmount;
    txAmount = winAmount;
    resultText = `🎉 *BENAR\\!* \\+${escapeMarkdown(winAmount.toLocaleString())} Emas \\(3x${clericBuff ? " × 2 Berkah" : ""}\\)`;
  } else {
    newCash = player.cash - amount;
    txAmount = -amount;
    resultText = `❌ *SALAH\\!* Angkanya *${secret}*\\. \\-${escapeMarkdown(amount.toLocaleString())} Emas`;
  }

  await updatePlayer(telegramId, { cash: newCash });
  await addTransaction(player.id, win ? "gamble_win" : "gamble_loss", txAmount, `Tebak angka`);

  const lines = [
    "🃏 *TEBAK ANGKA 1\\-10*", "",
    `Taruhan: *${escapeMarkdown(amount.toLocaleString())} Emas*`,
    `Tebakanmu: *${guess}*`,
    `Angka rahasia: *${secret}*`, "",
    resultText,
    `💼 Cash: *${escapeMarkdown(newCash.toLocaleString())} Emas*`,
  ];

  await bot.sendMessage(chatId, lines.join("\n"), { parse_mode: "MarkdownV2" });
}

function parseBet(arg: string | undefined, cash: number): { valid: boolean; amount?: number; error?: string } {
  if (!arg) return { valid: false, error: "Masukkan jumlah taruhan! Contoh: 500 atau all" };
  let amount: number;
  if (arg.toLowerCase() === "all") amount = cash;
  else amount = parseInt(arg);
  if (isNaN(amount) || amount <= 0) return { valid: false, error: "Jumlah taruhan tidak valid!" };
  if (amount < 10) return { valid: false, error: "Taruhan minimum 10 Emas!" };
  if (amount > cash) return { valid: false, error: `Cash tidak cukup! Cash kamu: ${cash.toLocaleString()} Emas` };
  if (amount > 50000) return { valid: false, error: "Taruhan maksimum 50.000 Emas per sekali judi!" };
  return { valid: true, amount };
}
