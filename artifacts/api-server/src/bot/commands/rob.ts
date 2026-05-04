import TelegramBot from "node-telegram-bot-api";
import { getPlayer, getAllPlayers, updatePlayer, addTransaction, giveExpAndLevel, getRichestPlayer } from "../db.js";
import { ROB_COOLDOWN_MS, ROB_SUCCESS_CHANCE, JAIL_DURATION_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent, getEffectiveCooldown } from "../events.js";
import { rollMiniEvent } from "../mini-events.js";
import { applyStatusToReward, applyStatusToSuccess, addStatus, formatStatuses } from "../player-status.js";
import { checkAchievements } from "../achievements.js";

export async function handleRob(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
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
      await bot.sendMessage(chatId, `🔒 Kamu masih dalam penjara!\n⏳ Bebas dalam: *${formatCooldown(jailTimeLeft)}*\n\n💡 Rogue bisa gunakan /skill untuk kabur!`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { isInJail: false, jailUntil: null });
  }

  const effectiveCooldown = getEffectiveCooldown(ROB_COOLDOWN_MS);
  if (player.lastRob) {
    const timeSinceRob = Date.now() - player.lastRob.getTime();
    if (timeSinceRob < effectiveCooldown) {
      const remaining = effectiveCooldown - timeSinceRob;
      await bot.sendMessage(chatId, `⏳ Kamu masih dalam masa pengejaran!\n\nTunggu *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
      return;
    }
  }

  const event = getCurrentEvent();
  const allPlayers = await getAllPlayers();

  // === BOUNTY HUNTER: find richest player ===
  let bountyTarget: (typeof allPlayers)[0] | null = null;
  if (event.bountyHunter) {
    const richest = await getRichestPlayer();
    if (richest && richest.telegramId !== telegramId && !richest.isInJail) {
      bountyTarget = richest;
    }
  }

  const normalTargets = allPlayers.filter(p =>
    p.telegramId !== telegramId && !p.isInJail && p.cash >= 50
  );

  let targets = [...normalTargets];
  if (bountyTarget) {
    const alreadyInList = targets.some(t => t.telegramId === bountyTarget!.telegramId);
    if (!alreadyInList) targets.push(bountyTarget);
  }

  if (targets.length === 0) {
    await bot.sendMessage(chatId, `😔 Tidak ada target yang bisa dirampok sekarang.`);
    return;
  }

  let target = targets[Math.floor(Math.random() * targets.length)]!;

  const rogueBuff = player.activeBuffType === "rogue_buff";
  if (rogueBuff) await updatePlayer(telegramId, { activeBuffType: null });

  const isRobbingBounty = bountyTarget !== null && target.telegramId === bountyTarget.telegramId;

  // [STATUS] Apply status to success rate
  let successChance = ROB_SUCCESS_CHANCE;
  if (player.characterClass === "rogue") successChance += 0.15;
  if (event.robBonusChance > 0) successChance += event.robBonusChance;
  if (isRobbingBounty) successChance += 0.1;
  if (event.successBonus) successChance += event.successBonus;
  // Apply player statuses (blessed, cursed, lucky, etc.)
  successChance = applyStatusToSuccess(telegramId, successChance);

  const bonuses: string[] = [];
  if (player.characterClass === "rogue") bonuses.push("🗡️ Passive Rogue: +15% sukses");
  if (event.robBonusChance > 0) bonuses.push(`${event.emoji} Event ${event.name}: +${Math.round(event.robBonusChance * 100)}% sukses`);
  if (rogueBuff) bonuses.push("💨 Skill Kabur: bebas penjara jika gagal");
  if (isRobbingBounty) bonuses.push("🎯 Target Bounty: +10% sukses, loot lebih besar!");
  if (event.successBonus) bonuses.push(`${event.emoji} ${event.name}: +${Math.round(event.successBonus * 100)}% sukses`);
  if (event.ghostMode) bonuses.push("👻 Ghost Mode: korban tidak dapat notifikasi!");
  if (event.revengeMode) bonuses.push("🔥 Revenge Mode: korban mendapat buff balas dendam!");
  if (event.cooldownReduction) bonuses.push(`${event.emoji} ${event.name}: cooldown -${Math.round(event.cooldownReduction * 100)}%`);

  const success = Math.random() < Math.min(successChance, 0.9);

  if (success) {
    let lootMin = target.cash * 0.1;
    let lootMax = target.cash * 0.4;

    if (target.characterClass === "warrior" && !isRobbingBounty) { lootMin *= 0.7; lootMax *= 0.7; }
    if (isRobbingBounty) { lootMin = target.cash * 0.4; lootMax = target.cash * 0.7; }

    let stolenAmount = randomInt(Math.floor(lootMin), Math.max(Math.floor(lootMax), Math.floor(lootMin) + 1));

    if (player.characterClass === "rogue") stolenAmount = Math.floor(stolenAmount * 1.2);
    if (event.robBonusLoot > 0) stolenAmount = Math.floor(stolenAmount * (1 + event.robBonusLoot));

    // [EVENT] blood_moon crime multiplier
    if (event.crimeMultiplier && event.crimeMultiplier > 1) {
      stolenAmount = Math.floor(stolenAmount * event.crimeMultiplier);
      bonuses.push(`${event.emoji} *${event.name}:* loot ×${event.crimeMultiplier}!`);
    }

    // [EVENT] black_market +30% bonus loot
    if (event.blackMarket) {
      stolenAmount = Math.floor(stolenAmount * 1.3);
      bonuses.push(`${event.emoji} *${event.name}:* loot +30% (Pasar Gelap)!`);
    }

    stolenAmount = Math.min(stolenAmount, target.cash);
    if (stolenAmount <= 0) stolenAmount = Math.min(1, target.cash);

    // [STATUS] Apply player status effects to stolen amount
    const { amount: afterStatus, modifiers: statusMods } = applyStatusToReward(telegramId, stolenAmount);
    stolenAmount = afterStatus;
    bonuses.push(...statusMods);

    let expGain = Math.floor(30 * event.expMultiplier);
    if (isRobbingBounty) expGain = Math.floor(expGain * 1.5);

    await updatePlayer(telegramId, { cash: player.cash + stolenAmount, lastRob: new Date(), totalRobSuccess: player.totalRobSuccess + 1 });
    await updatePlayer(target.telegramId, { cash: target.cash - stolenAmount });
    await addTransaction(player.id, isRobbingBounty ? "rob_bounty_success" : "rob_success", stolenAmount, `Merampok ${target.characterName}${isRobbingBounty ? " [BOUNTY]" : ""}`);
    await addTransaction(target.id, "rob_victim", -stolenAmount, `Dirampok oleh ${player.characterName}${isRobbingBounty ? " [BOUNTY]" : ""}`);
    const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

    // [MINI EVENT] 8% chance on success
    const mini = rollMiniEvent(telegramId, player.characterName, "rob", player.cash + stolenAmount);
    if (mini.triggered && mini.goldDelta !== 0) {
      await updatePlayer(telegramId, { cash: player.cash + stolenAmount + mini.goldDelta });
      await addTransaction(player.id, mini.goldDelta > 0 ? "mini_event_bonus" : "mini_event_loss", mini.goldDelta, `Mini event rampok`);
    }

    // [ACHIEVEMENT] check
    const updatedPlayer = { ...player, cash: player.cash + stolenAmount, totalRobSuccess: player.totalRobSuccess + 1, level: newLevel };
    const { totalGold: achGold, message: achMsg } = checkAchievements(telegramId, updatedPlayer, { actionType: "rob", levelReached: newLevel });
    if (achGold > 0) {
      await updatePlayer(telegramId, { cash: player.cash + stolenAmount + (mini.goldDelta ?? 0) + achGold });
      await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
    }

    let text = isRobbingBounty
      ? `🎯 *BOUNTY BERHASIL DIRAMPOK!*\n\n💰 *${target.characterName}* (target bounty) berhasil kamu rampok!\n\n`
      : `🦹 *PERAMPOKAN BERHASIL!*\n\nKamu berhasil merampok *${target.characterName}*!\n\n`;

    text += `💰 Hasil: *+${stolenAmount.toLocaleString()} Emas*\n⚡ EXP: *+${expGain}*\n💼 Cash: *${(player.cash + stolenAmount).toLocaleString()} Emas*`;
    if (bonuses.length > 0) text += `\n\n${bonuses.join("\n")}`;

    const statusStr = formatStatuses(telegramId);
    if (statusStr) text += `\n\n🔮 *Status aktif:* ${statusStr}`;

    const cooldownLabel = event.cooldownReduction ? `${Math.round(effectiveCooldown / 60_000)}m` : "5 menit";
    text += `\n\n⏰ Tunggu ${cooldownLabel} sebelum merampok lagi`;
    if (leveled) text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}!`;
    if (mini.triggered) text += `\n\n${mini.message}`;
    if (achMsg) text += `\n${achMsg}`;

    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });

    // [EVENT] ghost_mode: skip victim notification
    if (!event.ghostMode) {
      try {
        const victimMsg = isRobbingBounty
          ? `😱 *KAMU DIRAMPOK SEBAGAI TARGET BOUNTY!*\n\n${player.characterName} merampokmu!\nKehilangan: *${stolenAmount.toLocaleString()} Emas*\n💼 Sisa Cash: *${(target.cash - stolenAmount).toLocaleString()} Emas*\n\n💡 Simpan uang di bank biar aman!`
          : `😱 *KAMU DIRAMPOK!*\n\n${player.characterName} merampok kamu!\nKehilangan: *${stolenAmount.toLocaleString()} Emas*\n💼 Sisa Cash: *${(target.cash - stolenAmount).toLocaleString()} Emas*\n\n💡 Simpan uang di bank biar aman!`;
        await bot.sendMessage(target.telegramId, victimMsg, { parse_mode: "Markdown" });
      } catch {}
    }

    // [EVENT] revenge_mode: give "revenged" status to victim
    if (event.revengeMode) {
      addStatus(target.telegramId, "revenged", 30 * 60_000); // 30 minutes
      try {
        await bot.sendMessage(
          target.telegramId,
          `🔥 *BALAS DENDAM!*\n\n${player.characterName} merampokmu, tapi kamu kini dibakar semangat!\n🔥 Status *Balas Dendam* aktif 30 menit: +20% reward semua aksi!\n\n_Saatnya membalas!_`,
          { parse_mode: "Markdown" }
        );
      } catch {}
    }

  } else {
    const noJail = rogueBuff || event.noJailOnFail;
    let fine = randomInt(50, 200);

    // [EVENT] blood_moon: penalty 2x
    if (event.penaltyMultiplier && event.penaltyMultiplier > 1) {
      fine = Math.floor(fine * event.penaltyMultiplier);
      bonuses.push(`${event.emoji} *${event.name}:* hukuman ×${event.penaltyMultiplier}! ☠️`);
    }

    const actualFine = Math.min(fine, player.cash);

    const updates: Parameters<typeof updatePlayer>[1] = {
      cash: player.cash - actualFine,
      lastRob: new Date(),
      totalRobFailed: player.totalRobFailed + 1,
    };

    if (!noJail) {
      let jailDur = JAIL_DURATION_MS;
      if (event.penaltyMultiplier && event.penaltyMultiplier > 1) jailDur = Math.floor(jailDur * event.penaltyMultiplier);
      updates.isInJail = true;
      updates.jailUntil = new Date(Date.now() + jailDur);
    }

    await updatePlayer(telegramId, updates);
    await addTransaction(player.id, "jail_fine", -actualFine, `Denda perampokan gagal`);

    // [ACHIEVEMENT] check for jail count
    const updatedPlayer = { ...player, totalRobFailed: player.totalRobFailed + 1 };
    const { totalGold: achGold, message: achMsg } = checkAchievements(telegramId, updatedPlayer, { actionType: "rob" });
    if (achGold > 0) {
      await updatePlayer(telegramId, { cash: player.cash - actualFine + achGold });
      await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
    }

    if (noJail) {
      const reason = rogueBuff ? "Skill *Kabur* aktif" : `Event *${event.name}*`;
      let txt = `🚔 *PERAMPOKAN GAGAL!*\n\nKamu gagal merampok *${target.characterName}*!\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n✅ ${reason} — kamu TIDAK masuk penjara!`;
      if (bonuses.length > 0) txt += `\n\n${bonuses.join("\n")}`;
      if (achMsg) txt += `\n${achMsg}`;
      await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
    } else {
      const jailDur = event.penaltyMultiplier ? Math.floor(JAIL_DURATION_MS * event.penaltyMultiplier) : JAIL_DURATION_MS;
      let txt = `🚔 *PERAMPOKAN GAGAL! TERTANGKAP!*\n\nKamu gagal merampok *${target.characterName}*!\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n🔒 Masuk penjara selama *${formatCooldown(jailDur)}*\n\n💡 Rogue? Gunakan /skill untuk kabur!`;
      if (bonuses.length > 0) txt += `\n\n${bonuses.join("\n")}`;
      if (achMsg) txt += `\n${achMsg}`;
      await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
    }
  }
}
