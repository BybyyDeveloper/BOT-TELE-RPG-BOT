import TelegramBot from "node-telegram-bot-api";
import { logger } from "../lib/logger.js";
import { upsertChat, getAllPlayers, flushAllBankToCash, refundCashToBank, getAllChats } from "./db.js";
import { BOT_START_TIME, getLastKnownEventId, setLastKnownEventId } from "./state.js";
import { getCurrentEvent } from "./events.js";
import { handleStart } from "./commands/start.js";
import { handleRegister } from "./commands/register.js";
import { handleProfile } from "./commands/profile.js";
import { handleWork } from "./commands/work.js";
import { handleRob } from "./commands/rob.js";
import { handleBank, handleDeposit, handleWithdraw, handleTransfer } from "./commands/bank.js";
import { handleDuel } from "./commands/duel.js";
import { handleHeist, handleHeistMenu } from "./commands/heist.js";
import { handleLeaderboard, handleLeaderboardLevel } from "./commands/leaderboard.js";
import { handleMenu } from "./commands/menu.js";
import { handleClassInfo } from "./commands/classinfo.js";
import { handleGambleMenu, handleCoinFlip, handleDice, handleSlot, handleGuessNumber } from "./commands/gamble.js";
import { handleSkillInfo, handleUseSkill } from "./commands/skills.js";
import { handleDailyLogin, handleDailyEvent } from "./commands/daily.js";
import { handleHelp, handleHelpCallback } from "./commands/help.js";
import { handleOwnerMenu, handleOwnerCallback } from "./commands/owner-menu.js";
import { handleExchange } from "./commands/exchange.js";
import {
  handleBroadcast, handleForward, handleOwnerStats, handleListEvents,
  handleSetEvent, handleClearEvent, handleBebaskan, handleResetCooldown,
  handleBagiCash, handleWorldBoss, handleDisaster, handleTreasureRain,
  handleOwnerChaosSwitch, handleHapusKarakter, handleSetCash, handleKurangiCash,
} from "./commands/owner.js";
import { handleStore, handleBuy } from "./commands/store.js";
import { handleAttackBoss, handleBossInfo } from "./commands/worldevent.js";
import { purgeExpiredStatuses } from "./player-status.js";

// =============================================
// OFFLINE GUARD
// =============================================
const OFFLINE_CUTOFF_SECONDS = 60;

function isMessageStale(msg: TelegramBot.Message): boolean {
  const cutoff = BOT_START_TIME - OFFLINE_CUTOFF_SECONDS;
  return msg.date < cutoff;
}

// =============================================
// PLAYER ACTIVITY LOGGER
// =============================================
async function logPlayerActivity(msg: TelegramBot.Message): Promise<void> {
  const from = msg.from;
  const chat = msg.chat;
  if (!from) return;

  const chatTypeLabel =
    chat.type === "private" ? "PRIVATE" :
    chat.type === "group" ? "GRUP" :
    chat.type === "supergroup" ? "SUPERGRUP" : "CHANNEL";

  const chatName =
    chat.type === "private"
      ? (from.username ? `@${from.username}` : `${from.first_name ?? ""}`.trim())
      : (chat.title ?? `Chat ${chat.id}`);

  const playerName = from.username ? `@${from.username}` : `${from.first_name ?? ""} ${from.last_name ?? ""}`.trim();

  logger.info(
    { telegramId: from.id, playerName, chatId: chat.id, chatType: chatTypeLabel, chatName, command: msg.text?.split(" ")[0] ?? "(non-command)" },
    `[PLAYER] ${playerName} [${chatTypeLabel}] "${chatName}" — ${msg.text?.slice(0, 60) ?? "?"}`
  );
}

// =============================================
// BANK CORRUPTION TRANSITIONS
// =============================================
async function onBankCorruptionStart(bot: TelegramBot): Promise<void> {
  try {
    const { count, totalTransferred } = await flushAllBankToCash();
    logger.warn({ count, totalTransferred }, "[BANK CORRUPTION] Started");
    const chats = await getAllChats();
    for (const chat of chats) {
      try { await bot.sendMessage(chat.chatId, `🏛️💸 *EVENT: KORUPSI BANK!*\n\n⚠️ Bank telah dikorupsi!\n💰 Semua dana bank dikembalikan ke cash pemain.\n🚫 Bank *tidak dapat digunakan* selama event berlangsung.\n\n_Jaga cash-mu baik-baik!_ 🎭`, { parse_mode: "Markdown" }); await delay(150); } catch {}
    }
  } catch (err) {
    logger.error({ err }, "[BANK CORRUPTION] Error during start");
  }
}

async function onBankCorruptionEnd(bot: TelegramBot): Promise<void> {
  try {
    const { count, totalTransferred } = await refundCashToBank();
    logger.warn({ count, totalTransferred }, "[BANK CORRUPTION] Ended");
    const chats = await getAllChats();
    for (const chat of chats) {
      try { await bot.sendMessage(chat.chatId, `🏛️✅ *EVENT KORUPSI BANK BERAKHIR!*\n\nBank kembali normal.\n💰 *50% cash kamu* telah dipindahkan ke bank.\n🏦 Cek saldo dengan /bank`, { parse_mode: "Markdown" }); await delay(150); } catch {}
    }
  } catch (err) {
    logger.error({ err }, "[BANK CORRUPTION] Error during end");
  }
}

// =============================================
// EVENT WATCHER (every 30s)
// =============================================
function startEventWatcher(bot: TelegramBot): void {
  const check = async () => {
    try {
      const current = getCurrentEvent();
      const lastId = getLastKnownEventId();

      if (lastId === null) {
        setLastKnownEventId(current.id);
        logger.info({ eventId: current.id, eventName: current.name }, "[EVENT WATCHER] Initialized");
        return;
      }

      if (current.id !== lastId) {
        logger.warn({ from: lastId, to: current.id, eventName: current.name }, "[EVENT WATCHER] Event transition detected");

        const wasCorruption = lastId === "bank_corruption";
        const isCorruption = current.id === "bank_corruption";
        setLastKnownEventId(current.id);

        if (isCorruption && !wasCorruption) {
          await onBankCorruptionStart(bot);
        } else if (!isCorruption && wasCorruption) {
          await onBankCorruptionEnd(bot);
        } else {
          const chats = await getAllChats();
          const msg = `🎉 *EVENT BARU!*\n\n${current.emoji} *${current.name}*\n_${current.description}_\n\nSemangat bermain!`;
          for (const chat of chats) {
            try { await bot.sendMessage(chat.chatId, msg, { parse_mode: "Markdown" }); await delay(150); } catch {}
          }
        }
      }
    } catch (err) {
      logger.error({ err }, "[EVENT WATCHER] Error during check");
    }
  };

  setInterval(check, 30_000);
  check();
  logger.info("[EVENT WATCHER] Started (interval: 30s)");
}

// =============================================
// STATUS PURGER (every 5 minutes)
// =============================================
function startStatusPurger(): void {
  setInterval(() => { purgeExpiredStatuses(); }, 5 * 60_000);
  logger.info("[STATUS PURGER] Started (interval: 5m)");
}

// =============================================
// STARTUP: PRINT PLAYER LIST
// =============================================
async function printPlayerList(): Promise<void> {
  try {
    const players = await getAllPlayers();
    logger.info({ count: players.length }, "[STARTUP] ===== DAFTAR PEMAIN TERDAFTAR =====");
    players.forEach((p, i) => {
      logger.info(
        { no: i + 1, characterName: p.characterName, class: p.characterClass, level: p.level, telegramId: p.telegramId, username: `@${p.username}`, cash: p.cash, bankBalance: p.bankBalance, isInJail: p.isInJail },
        `[PLAYER ${i + 1}] ${p.characterName} (${p.characterClass}) Lv.${p.level} | @${p.username} | Cash: ${p.cash} | Bank: ${p.bankBalance}${p.isInJail ? " | 🔒 JAIL" : ""}`
      );
    });
    logger.info({ count: players.length }, "[STARTUP] ===== AKHIR DAFTAR PEMAIN =====");
  } catch (err) {
    logger.error({ err }, "[STARTUP] Failed to print player list");
  }
}

// =============================================
// CREATE BOT
// =============================================
export function createBot(): TelegramBot | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) { logger.warn("TELEGRAM_BOT_TOKEN not set, bot will not start"); return null; }

  const bot = new TelegramBot(token, { polling: true });

  logger.info({ cutoffSeconds: OFFLINE_CUTOFF_SECONDS }, "[BOT] Starting Telegram RPG Bot...");

  bot.on("polling_error", (error) => {
    logger.error({ error: error.message }, "[BOT] Telegram polling error");
  });

  // === GLOBAL MESSAGE HANDLER ===
  bot.on("message", async (msg) => {
    if (isMessageStale(msg)) {
      const age = BOT_START_TIME - msg.date;
      logger.warn({ from: msg.from?.username ?? msg.from?.id, ageSeconds: age }, `[OFFLINE GUARD] Skipping stale message`);
      return;
    }
    logPlayerActivity(msg).catch(() => {});
    const chat = msg.chat;
    upsertChat({ chatId: chat.id, chatType: chat.type, title: chat.title, username: chat.username, firstName: chat.first_name }).catch(() => {});
  });

  // === CALLBACK QUERY HANDLER (inline buttons) ===
  bot.on("callback_query", async (query) => {
    try {
      const data = query.data ?? "";

      if (data.startsWith("help_") || data === "help_main") {
        await handleHelpCallback(bot, query);
        return;
      }

      if (data.startsWith("owner_")) {
        await handleOwnerCallback(bot, query);
        return;
      }

      await bot.answerCallbackQuery(query.id);
    } catch (err) {
      logger.error({ err, data: query.data }, "[CALLBACK] Unhandled error");
      try { await bot.answerCallbackQuery(query.id, { text: "⚠️ Terjadi error, coba lagi." }); } catch {}
    }
  });

  // === CORE ===
  bot.onText(/\/start/, (msg) => { if (isMessageStale(msg)) return; handleStart(bot, msg).catch((e) => logger.error({ e }, "Error in /start")); });
  bot.onText(/\/menu/, (msg) => { if (isMessageStale(msg)) return; handleMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /menu")); });

  // /help — new inline button version
  bot.onText(/\/help/, (msg) => { if (isMessageStale(msg)) return; handleHelp(bot, msg).catch((e) => logger.error({ e }, "Error in /help")); });

  // /owner — inline owner panel
  bot.onText(/\/owner$/, (msg) => { if (isMessageStale(msg)) return; handleOwnerMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /owner")); });

  // === CHARACTER ===
  bot.onText(/\/daftar(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleRegister(bot, msg, args).catch((e) => logger.error({ e }, "Error in /daftar"));
  });
  bot.onText(/\/profil/, (msg) => { if (isMessageStale(msg)) return; handleProfile(bot, msg).catch((e) => logger.error({ e }, "Error in /profil")); });
  bot.onText(/\/kelas/, (msg) => { if (isMessageStale(msg)) return; handleClassInfo(bot, msg).catch((e) => logger.error({ e }, "Error in /kelas")); });

  // === SKILL ===
  bot.onText(/\/skillinfo/, (msg) => { if (isMessageStale(msg)) return; handleSkillInfo(bot, msg).catch((e) => logger.error({ e }, "Error in /skillinfo")); });
  bot.onText(/\/skill$/, (msg) => { if (isMessageStale(msg)) return; handleUseSkill(bot, msg).catch((e) => logger.error({ e }, "Error in /skill")); });

  // === DAILY ===
  bot.onText(/\/daily/, (msg) => { if (isMessageStale(msg)) return; handleDailyLogin(bot, msg).catch((e) => logger.error({ e }, "Error in /daily")); });
  bot.onText(/\/event/, (msg) => { if (isMessageStale(msg)) return; handleDailyEvent(bot, msg).catch((e) => logger.error({ e }, "Error in /event")); });

  // === ACTIONS ===
  bot.onText(/\/kerja/, (msg) => { if (isMessageStale(msg)) return; handleWork(bot, msg).catch((e) => logger.error({ e }, "Error in /kerja")); });
  bot.onText(/\/rampok(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleRob(bot, msg, args).catch((e) => logger.error({ e }, "Error in /rampok"));
  });
  bot.onText(/\/duel(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleDuel(bot, msg, args).catch((e) => logger.error({ e }, "Error in /duel"));
  });
  bot.onText(/\/heist(?:\s+(\d+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1] ? [match[1]] : [];
    handleHeist(bot, msg, args).catch((e) => logger.error({ e }, "Error in /heist"));
  });
  bot.onText(/\/target_heist/, (msg) => { if (isMessageStale(msg)) return; handleHeistMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /target_heist")); });

  // === BANK ===
  bot.onText(/\/bank$/, (msg) => { if (isMessageStale(msg)) return; handleBank(bot, msg).catch((e) => logger.error({ e }, "Error in /bank")); });
  bot.onText(/\/deposit(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleDeposit(bot, msg, args).catch((e) => logger.error({ e }, "Error in /deposit"));
  });
  bot.onText(/\/tarik(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleWithdraw(bot, msg, args).catch((e) => logger.error({ e }, "Error in /tarik"));
  });
  bot.onText(/\/transfer(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleTransfer(bot, msg, args).catch((e) => logger.error({ e }, "Error in /transfer"));
  });

  // === EXCHANGE (new) ===
  bot.onText(/\/tukarkan(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleExchange(bot, msg, args).catch((e) => logger.error({ e }, "Error in /tukarkan"));
  });

  // === STORE ===
  bot.onText(/\/toko/, (msg) => { if (isMessageStale(msg)) return; handleStore(bot, msg).catch((e) => logger.error({ e }, "Error in /toko")); });
  bot.onText(/\/beli(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleBuy(bot, msg, args).catch((e) => logger.error({ e }, "Error in /beli"));
  });

  // === LEADERBOARD ===
  bot.onText(/\/top$/, (msg) => { if (isMessageStale(msg)) return; handleLeaderboard(bot, msg).catch((e) => logger.error({ e }, "Error in /top")); });
  bot.onText(/\/toplevel/, (msg) => { if (isMessageStale(msg)) return; handleLeaderboardLevel(bot, msg).catch((e) => logger.error({ e }, "Error in /toplevel")); });

  // === GAMBLE ===
  bot.onText(/\/gamble/, (msg) => { if (isMessageStale(msg)) return; handleGambleMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /gamble")); });
  bot.onText(/\/coinflip(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleCoinFlip(bot, msg, args).catch((e) => logger.error({ e }, "Error in /coinflip"));
  });
  bot.onText(/\/dice(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleDice(bot, msg, args).catch((e) => logger.error({ e }, "Error in /dice"));
  });
  bot.onText(/\/slot(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleSlot(bot, msg, args).catch((e) => logger.error({ e }, "Error in /slot"));
  });
  bot.onText(/\/tebak(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleGuessNumber(bot, msg, args).catch((e) => logger.error({ e }, "Error in /tebak"));
  });

  // === WORLD EVENTS (player) ===
  bot.onText(/\/serangboss/, (msg) => { if (isMessageStale(msg)) return; handleAttackBoss(bot, msg).catch((e) => logger.error({ e }, "Error in /serangboss")); });
  bot.onText(/\/infoboss/, (msg) => { if (isMessageStale(msg)) return; handleBossInfo(bot, msg).catch((e) => logger.error({ e }, "Error in /infoboss")); });

  // === OWNER COMMANDS ===
  bot.onText(/\/broadcast(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleBroadcast(bot, msg, args).catch((e) => logger.error({ e }, "Error in /broadcast"));
  });
  bot.onText(/\/forward/, (msg) => { if (isMessageStale(msg)) return; handleForward(bot, msg).catch((e) => logger.error({ e }, "Error in /forward")); });
  bot.onText(/\/ownerstats/, (msg) => { if (isMessageStale(msg)) return; handleOwnerStats(bot, msg).catch((e) => logger.error({ e }, "Error in /ownerstats")); });
  bot.onText(/\/listevents/, (msg) => { if (isMessageStale(msg)) return; handleListEvents(bot, msg).catch((e) => logger.error({ e }, "Error in /listevents")); });
  bot.onText(/\/setevent(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleSetEvent(bot, msg, args, () => onBankCorruptionStart(bot), () => onBankCorruptionEnd(bot)).catch((e) => logger.error({ e }, "Error in /setevent"));
  });
  bot.onText(/\/clearevent/, (msg) => { if (isMessageStale(msg)) return; handleClearEvent(bot, msg, () => onBankCorruptionEnd(bot)).catch((e) => logger.error({ e }, "Error in /clearevent")); });
  bot.onText(/\/bebaskan(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleBebaskan(bot, msg, args).catch((e) => logger.error({ e }, "Error in /bebaskan"));
  });
  bot.onText(/\/resetcd(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleResetCooldown(bot, msg, args).catch((e) => logger.error({ e }, "Error in /resetcd"));
  });
  bot.onText(/\/bagicash(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleBagiCash(bot, msg, args).catch((e) => logger.error({ e }, "Error in /bagicash"));
  });

  // === OWNER: NEW COMMANDS ===
  bot.onText(/\/hapuskarakter(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleHapusKarakter(bot, msg, args).catch((e) => logger.error({ e }, "Error in /hapuskarakter"));
  });
  bot.onText(/\/setcash(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleSetCash(bot, msg, args).catch((e) => logger.error({ e }, "Error in /setcash"));
  });
  bot.onText(/\/kurangicash(?:\s+(.+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleKurangiCash(bot, msg, args).catch((e) => logger.error({ e }, "Error in /kurangicash"));
  });

  // === OWNER: WORLD EVENTS ===
  bot.onText(/\/worldboss(?:\s+(\d+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1] ? [match[1]] : [];
    handleWorldBoss(bot, msg, args).catch((e) => logger.error({ e }, "Error in /worldboss"));
  });
  bot.onText(/\/disaster/, (msg) => { if (isMessageStale(msg)) return; handleDisaster(bot, msg).catch((e) => logger.error({ e }, "Error in /disaster")); });
  bot.onText(/\/treasurerain(?:\s+(\d+))?/, (msg, match) => {
    if (isMessageStale(msg)) return;
    const args = match?.[1] ? [match[1]] : [];
    handleTreasureRain(bot, msg, args).catch((e) => logger.error({ e }, "Error in /treasurerain"));
  });
  bot.onText(/\/chaosswitch/, (msg) => { if (isMessageStale(msg)) return; handleOwnerChaosSwitch(bot, msg).catch((e) => logger.error({ e }, "Error in /chaosswitch")); });

  // === POST-INIT ===
  printPlayerList();
  startEventWatcher(bot);
  startStatusPurger();

  logger.info("[BOT] Telegram RPG Bot started successfully!");
  return bot;
}

function delay(ms: number): Promise<void> { return new Promise(r => setTimeout(r, ms)); }
