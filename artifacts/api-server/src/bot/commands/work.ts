import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { WORK_JOBS, WORK_COOLDOWN_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent, getEffectiveCooldown } from "../events.js";
import { rollMiniEvent } from "../mini-events.js";
import { applyStatusToReward, formatStatuses } from "../player-status.js";
import { checkAchievements } from "../achievements.js";

// Wealth soft-cap: anti-inflation for very rich players (work only)
function applyWealthCap(totalWealth: number, reward: number): { reward: number; capMsg: string | null } {
  if (totalWealth >= 500_000) return { reward: Math.floor(reward * 0.70), capMsg: "📉 Pajak Kekayaan: -30% (total >500k)" };
  if (totalWealth >= 200_000) return { reward: Math.floor(reward * 0.80), capMsg: "📉 Pajak Kekayaan: -20% (total >200k)" };
  if (totalWealth >= 50_000)  return { reward: Math.floor(reward * 0.90), capMsg: "📉 Pajak Kekayaan: -10% (total >50k)" };
  return { reward, capMsg: null };
}

export async function handleWork(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  if (player.isInJail) {
    const jailTimeLeft = player.jailUntil ? player.jailUntil.getTime() - Date.now() : 0;
    if (jailTimeLeft > 0) {
      await bot.sendMessage(chatId, `🔒 Kamu sedang dalam penjara!\n\n⏳ Bebas dalam: *${formatCooldown(jailTimeLeft)}*`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { isInJail: false, jailUntil: null });
  }

  const effectiveCooldown = getEffectiveCooldown(WORK_COOLDOWN_MS);
  if (player.lastWork) {
    const timeSinceWork = Date.now() - player.lastWork.getTime();
    if (timeSinceWork < effectiveCooldown) {
      const remaining = effectiveCooldown - timeSinceWork;
      await bot.sendMessage(chatId, `⏳ Kamu masih lelah bekerja!\n\nIstirahat dulu selama *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
      return;
    }
  }

  const event = getCurrentEvent();
  const job = WORK_JOBS[Math.floor(Math.random() * WORK_JOBS.length)]!;

  let baseEarned = randomInt(job.minPay, job.maxPay);
  const bonuses: string[] = [];

  // [EVENT] time_freeze notice
  if (event.cooldownReduction && event.cooldownReduction > 0) {
    bonuses.push(`${event.emoji} *${event.name}:* cooldown -${Math.round(event.cooldownReduction * 100)}%`);
  }

  // Mage skill buff: 2.5x pay
  const mageBuff = player.activeBuffType === "mage_buff";
  if (mageBuff) {
    baseEarned = Math.floor(baseEarned * 2.5);
    bonuses.push("✨ *Mantra Emas aktif!* (2.5x upah)");
    await updatePlayer(telegramId, { activeBuffType: null });
  }

  // Mage passive: 25% critical work
  if (!mageBuff && player.characterClass === "mage" && Math.random() < 0.25) {
    baseEarned = Math.floor(baseEarned * 1.5);
    bonuses.push("🔮 *Critical work!* (+50% bonus, passive Mage)");
  }

  // [EVENT] workMultiplier
  if (event.workMultiplier > 1) {
    baseEarned = Math.floor(baseEarned * event.workMultiplier);
    bonuses.push(`${event.emoji} *Event ${event.name}!* (x${event.workMultiplier} upah)`);
  }

  // [EVENT] rewardMultiplier (tax_season, lucky_day, etc.)
  if (event.rewardMultiplier && event.rewardMultiplier !== 1) {
    baseEarned = Math.floor(baseEarned * event.rewardMultiplier);
    if (event.rewardMultiplier < 1) bonuses.push(`${event.emoji} *${event.name}:* reward ×${event.rewardMultiplier} 📜`);
    else bonuses.push(`${event.emoji} *${event.name}:* reward ×${event.rewardMultiplier} 🍀`);
  }

  // [EVENT] Gold Rush bonus
  let bonusGold = 0;
  if (event.bonusGoldMax > 0 && Math.random() < 0.4) {
    bonusGold = randomInt(event.bonusGoldMin, event.bonusGoldMax);
    bonuses.push(`💎 *Demam Emas!* Bonus +${bonusGold.toLocaleString()} Emas`);
  }

  // [STATUS] Apply player status effects to reward
  const { amount: afterStatus, modifiers: statusMods } = applyStatusToReward(telegramId, baseEarned);
  baseEarned = afterStatus;
  bonuses.push(...statusMods);

  // [EVENT] double_or_nothing: 50% chance 2x OR 0
  let doubleOrNothingMsg: string | null = null;
  if (event.doubleOrNothing) {
    if (Math.random() < 0.5) {
      baseEarned = baseEarned * 2;
      doubleOrNothingMsg = `🎲 *Double or Nothing: DOUBLE!* (2x reward!)`;
    } else {
      baseEarned = 0;
      doubleOrNothingMsg = `🎲 *Double or Nothing: NOTHING!* (reward 0)`;
    }
  }

  // [ANTI-INFLATION] Wealth soft cap (applied after event bonuses)
  const { reward: cappedReward, capMsg } = applyWealthCap(player.cash + player.bankBalance, baseEarned);
  baseEarned = cappedReward;
  if (capMsg) bonuses.push(capMsg);

  const totalEarned = baseEarned + bonusGold;
  const expGain = Math.floor(job.expGain * event.expMultiplier);

  await updatePlayer(telegramId, { cash: player.cash + totalEarned, lastWork: new Date() });
  await addTransaction(player.id, "work", totalEarned, `Bekerja sebagai ${job.name}`);
  const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

  // [MINI EVENT] 8% chance
  const mini = rollMiniEvent(telegramId, player.characterName, "work", player.cash + totalEarned);
  if (mini.triggered && mini.goldDelta !== 0) {
    await updatePlayer(telegramId, { cash: player.cash + totalEarned + mini.goldDelta });
    await addTransaction(player.id, mini.goldDelta > 0 ? "mini_event_bonus" : "mini_event_loss", mini.goldDelta, `Mini event kerja`);
  }

  // [ACHIEVEMENT] check
  const updatedPlayer = { ...player, cash: player.cash + totalEarned, level: newLevel };
  const { totalGold: achGold, message: achMsg } = checkAchievements(telegramId, updatedPlayer, {
    actionType: "work",
    levelReached: newLevel,
  });
  if (achGold > 0) {
    await updatePlayer(telegramId, { cash: player.cash + totalEarned + (mini.goldDelta ?? 0) + achGold });
    await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
  }

  const cooldownLabel = event.cooldownReduction ? `${Math.round(effectiveCooldown / 60_000)}m` : "1 menit";

  let text = `${job.emoji} *KERJA: ${job.name.toUpperCase()}*\n\nKamu berhasil menyelesaikan pekerjaan!\n\n`;
  text += `💰 Upah: *+${totalEarned.toLocaleString()} Emas*\n`;
  text += `⚡ EXP: *+${expGain}*\n`;
  text += `💼 Total Cash: *${(player.cash + totalEarned).toLocaleString()} Emas*\n`;
  if (bonuses.length > 0) text += `\n${bonuses.join("\n")}`;
  if (doubleOrNothingMsg) text += `\n${doubleOrNothingMsg}`;

  const statusStr = formatStatuses(telegramId);
  if (statusStr) text += `\n\n🔮 *Status aktif:* ${statusStr}`;

  text += `\n\n⏰ Bekerja lagi dalam ${cooldownLabel}`;
  if (leveled) text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}! Statistikmu meningkat!`;
  if (mini.triggered) text += `\n\n${mini.message}`;
  if (achMsg) text += `\n${achMsg}`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
