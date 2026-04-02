import TelegramBot from "node-telegram-bot-api";
import { logger } from "../lib/logger.js";
import { upsertChat } from "./db.js";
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
import { handleBroadcast, handleForward, handleOwnerStats } from "./commands/owner.js";

export function createBot(): TelegramBot | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) { logger.warn("TELEGRAM_BOT_TOKEN not set, bot will not start"); return null; }

  const bot = new TelegramBot(token, { polling: true });
  logger.info("Telegram RPG Bot starting...");

  bot.on("polling_error", (error) => {
    logger.error({ error: error.message }, "Telegram polling error");
  });

  // === TRACK ALL INCOMING MESSAGES ===
  bot.on("message", (msg) => {
    const chat = msg.chat;
    upsertChat({
      chatId: chat.id,
      chatType: chat.type,
      title: chat.title,
      username: chat.username,
      firstName: chat.first_name,
    }).catch(() => {});
  });

  // === CORE ===
  bot.onText(/\/start/, (msg) => { handleStart(bot, msg).catch((e) => logger.error({ e }, "Error in /start")); });
  bot.onText(/\/menu/, (msg) => { handleMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /menu")); });
  bot.onText(/\/help/, (msg) => { handleMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /help")); });

  // === CHARACTER ===
  bot.onText(/\/daftar(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleRegister(bot, msg, args).catch((e) => logger.error({ e }, "Error in /daftar"));
  });
  bot.onText(/\/profil/, (msg) => { handleProfile(bot, msg).catch((e) => logger.error({ e }, "Error in /profil")); });
  bot.onText(/\/kelas/, (msg) => { handleClassInfo(bot, msg).catch((e) => logger.error({ e }, "Error in /kelas")); });

  // === SKILL ===
  bot.onText(/\/skillinfo/, (msg) => { handleSkillInfo(bot, msg).catch((e) => logger.error({ e }, "Error in /skillinfo")); });
  bot.onText(/\/skill$/, (msg) => { handleUseSkill(bot, msg).catch((e) => logger.error({ e }, "Error in /skill")); });

  // === DAILY ===
  bot.onText(/\/daily/, (msg) => { handleDailyLogin(bot, msg).catch((e) => logger.error({ e }, "Error in /daily")); });
  bot.onText(/\/event/, (msg) => { handleDailyEvent(bot, msg).catch((e) => logger.error({ e }, "Error in /event")); });

  // === ACTIONS ===
  bot.onText(/\/kerja/, (msg) => { handleWork(bot, msg).catch((e) => logger.error({ e }, "Error in /kerja")); });
  bot.onText(/\/rampok(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleRob(bot, msg, args).catch((e) => logger.error({ e }, "Error in /rampok"));
  });
  bot.onText(/\/duel(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleDuel(bot, msg, args).catch((e) => logger.error({ e }, "Error in /duel"));
  });
  bot.onText(/\/heist(?:\s+(\d+))?/, (msg, match) => {
    const args = match?.[1] ? [match[1]] : [];
    handleHeist(bot, msg, args).catch((e) => logger.error({ e }, "Error in /heist"));
  });
  bot.onText(/\/targetheist/, (msg) => { handleHeistMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /targetheist")); });

  // === BANK ===
  bot.onText(/\/bank/, (msg) => { handleBank(bot, msg).catch((e) => logger.error({ e }, "Error in /bank")); });
  bot.onText(/\/deposit(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleDeposit(bot, msg, args).catch((e) => logger.error({ e }, "Error in /deposit"));
  });
  bot.onText(/\/tarik(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleWithdraw(bot, msg, args).catch((e) => logger.error({ e }, "Error in /tarik"));
  });
  bot.onText(/\/transfer(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleTransfer(bot, msg, args).catch((e) => logger.error({ e }, "Error in /transfer"));
  });

  // === CASINO ===
  bot.onText(/\/kasino/, (msg) => { handleGambleMenu(bot, msg).catch((e) => logger.error({ e }, "Error in /kasino")); });
  bot.onText(/\/koin(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleCoinFlip(bot, msg, args).catch((e) => logger.error({ e }, "Error in /koin"));
  });
  bot.onText(/\/dadu(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleDice(bot, msg, args).catch((e) => logger.error({ e }, "Error in /dadu"));
  });
  bot.onText(/\/slot(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleSlot(bot, msg, args).catch((e) => logger.error({ e }, "Error in /slot"));
  });
  bot.onText(/\/tebaknomor(?:\s+(.+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleGuessNumber(bot, msg, args).catch((e) => logger.error({ e }, "Error in /tebaknomor"));
  });

  // === LEADERBOARD ===
  bot.onText(/\/top$/, (msg) => { handleLeaderboard(bot, msg).catch((e) => logger.error({ e }, "Error in /top")); });
  bot.onText(/\/toplevel/, (msg) => { handleLeaderboardLevel(bot, msg).catch((e) => logger.error({ e }, "Error in /toplevel")); });

  // === OWNER ===
  bot.onText(/\/broadcast(?:\s+([\s\S]+))?/, (msg, match) => {
    const args = match?.[1]?.trim().split(/\s+/) ?? [];
    handleBroadcast(bot, msg, args).catch((e) => logger.error({ e }, "Error in /broadcast"));
  });
  bot.onText(/\/forward/, (msg) => { handleForward(bot, msg).catch((e) => logger.error({ e }, "Error in /forward")); });
  bot.onText(/\/ownerstats/, (msg) => { handleOwnerStats(bot, msg).catch((e) => logger.error({ e }, "Error in /ownerstats")); });

  logger.info("Telegram RPG Bot started successfully!");
  return bot;
}
