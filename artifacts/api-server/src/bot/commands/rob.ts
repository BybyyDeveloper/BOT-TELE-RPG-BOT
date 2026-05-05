import TelegramBot from "node-telegram-bot-api";
import { getPlayer, getAllPlayers, updatePlayer, addTransaction, giveExpAndLevel, getRichestPlayer } from "../db.js";
import { ROB_COOLDOWN_MS, ROB_SUCCESS_CHANCE, JAIL_DURATION_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent, getEffectiveCooldown } from "../events.js";
import { rollMiniEvent } from "../mini-events.js";
import { applyStatusToReward, applyStatusToSuccess, addStatus, formatStatuses } from "../player-status.js";
import { checkAchievements } from "../achievements.js";
import { logger } from "../../lib/logger.js";

export async function handleRob(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  try {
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

    // Filter targets — exclude self, jailed, broke, and those with shield_pro
    const normalTargets = allPlayers.filter(p =>
      p.telegramId !== telegramId &&
      !p.isInJail &&
      p.cash >= 50 &&
      p.activeBuffType !== "shield_pro" // skip shield_pro players
    );

    let targets = [...normalTargets];
    if (bountyTarget && !targets.some(t => t.telegramId === bountyTarget!.telegramId)) {
      // Bounty targets bypass shield_pro
      targets.push(bountyTarget);
    }

    if (targets.length === 0) {
      // Check if all were filtered due to shield_pro
      const shieldedCount = allPlayers.filter(p =>
        p.telegramId !== telegramId && !p.isInJail && p.cash >= 50 && p.activeBuffType === "shield_pro"
      ).length;

      if (shieldedCount > 0) {
        await bot.sendMessage(chatId, `🔰 Semua target aktif sedang *terlindungi* oleh Pelindung Pro!\n\nCoba lagi nanti.`, { parse_mode: "Markdown" });
      } else {
        await bot.sendMessage(chatId, `😔 Tidak ada target yang bisa dirampok sekarang.`);
      }
      return;
    }

    const target = targets[Math.floor(Math.random() * targets.length)]!;

    // Read buffs
    const rogueBuff = player.activeBuffType === "rogue_buff";
    const insuranceBuff = player.activeBuffType === "insurance";

    // Consume buff if present
    if (rogueBuff || insuranceBuff) await updatePlayer(telegramId, { activeBuffType: null });

    // Check if target has shield_pro (for bounty targets that bypass the filter)
    const targetHasShield = target.activeBuffType === "shield_pro";
    if (targetHasShield) {
      // Consume target's shield
      await updatePlayer(target.telegramId, { activeBuffType: null });
      await bot.sendMessage(chatId, `🔰 *SERANGAN DIBLOKIR!*\n\n*${target.characterName}* dilindungi oleh *Pelindung Pro*!\nSeranganmu tidak berhasil, tapi tidak ada hukuman.\n\n_Pelindung Pro mereka habis, coba lagi!_`, { parse_mode: "Markdown" });
      // Still apply cooldown
      await updatePlayer(telegramId, { lastRob: new Date() });
      return;
    }

    const isRobbingBounty = bountyTarget !== null && target.telegramId === bountyTarget.telegramId;

    let successChance = ROB_SUCCESS_CHANCE;
    if (player.characterClass === "rogue") successChance += 0.15;
    if (event.robBonusChance > 0) successChance += event.robBonusChance;
    if (isRobbingBounty) successChance += 0.1;
    if (event.successBonus) successChance += event.successBonus;
    successChance = applyStatusToSuccess(telegramId, successChance);

    const bonuses: string[] = [];
    if (player.characterClass === "rogue") bonuses.push("🗡️ Passive Rogue: +15% sukses");
    if (event.robBonusChance > 0) bonuses.push(`${event.emoji} Event ${event.name}: +${Math.round(event.robBonusChance * 100)}% sukses`);
    if (rogueBuff) bonuses.push("💨 Skill Kabur: bebas penjara jika gagal");
    if (insuranceBuff) bonuses.push("🛡️ Asuransi: tidak rugi & tidak masuk penjara jika gagal!");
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
      if (event.crimeMultiplier && event.crimeMultiplier > 1) {
        stolenAmount = Math.floor(stolenAmount * event.crimeMultiplier);
        bonuses.push(`${event.emoji} *${event.name}:* loot ×${event.crimeMultiplier}!`);
      }
      if (event.blackMarket) {
        stolenAmount = Math.floor(stolenAmount * 1.3);
        bonuses.push(`${event.emoji} *${event.name}:* loot +30% (Pasar Gelap)!`);
      }

      stolenAmount = Math.min(stolenAmount, target.cash);
      if (stolenAmount <= 0) stolenAmount = Math.min(1, target.cash);

      const { amount: afterStatus, modifiers: statusMods } = applyStatusToReward(telegramId, stolenAmount);
      stolenAmount = afterStatus;
      bonuses.push(...statusMods);

      const expGain = Math.floor(30 * event.expMultiplier);

      await updatePlayer(telegramId, { cash: player.cash + stolenAmount, lastRob: new Date(), totalRobSuccess: player.totalRobSuccess + 1 });
      await updatePlayer(target.telegramId, { cash: target.cash - stolenAmount });
      await addTransaction(player.id, isRobbingBounty ? "rob_bounty_success" : "rob_success", stolenAmount, `Merampok ${target.characterName}${isRobbingBounty ? " [BOUNTY]" : ""}`);
      await addTransaction(target.id, "rob_victim", -stolenAmount, `Dirampok oleh ${player.characterName}${isRobbingBounty ? " [BOUNTY]" : ""}`);
      const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

      const mini = rollMiniEvent(telegramId, player.characterName, "rob", player.cash + stolenAmount);
      if (mini.triggered && mini.goldDelta !== 0) {
        await updatePlayer(telegramId, { cash: player.cash + stolenAmount + mini.goldDelta });
        await addTransaction(player.id, mini.goldDelta > 0 ? "mini_event_bonus" : "mini_event_loss", mini.goldDelta, `Mini event rampok`);
      }

      const updatedPlayer = { ...player, cash: player.cash + stolenAmount, totalRobSuccess: player.totalRobSuccess + 1, level: newLevel };
      const { totalGold: achGold, message: achMsg } = await checkAchievements(updatedPlayer, { actionType: "rob", levelReached: newLevel });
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

      if (!event.ghostMode) {
        try {
          const victimMsg = isRobbingBounty
            ? `😱 *KAMU DIRAMPOK SEBAGAI TARGET BOUNTY!*\n\n${player.characterName} merampokmu!\nKehilangan: *${stolenAmount.toLocaleString()} Emas*\n💼 Sisa Cash: *${(target.cash - stolenAmount).toLocaleString()} Emas*\n\n💡 Simpan uang di bank biar aman!`
            : `😱 *KAMU DIRAMPOK!*\n\n${player.characterName} merampok kamu!\nKehilangan: *${stolenAmount.toLocaleString()} Emas*\n💼 Sisa Cash: *${(target.cash - stolenAmount).toLocaleString()} Emas*\n\n💡 Simpan uang di bank biar aman! Atau beli 🔰 *Pelindung Pro* di /toko`;
          await bot.sendMessage(target.telegramId, victimMsg, { parse_mode: "Markdown" });
        } catch {}
      }

      if (event.revengeMode) {
        addStatus(target.telegramId, "revenged", 30 * 60_000);
        try {
          await bot.sendMessage(target.telegramId, `🔥 *BALAS DENDAM!*\n\n${player.characterName} merampokmu, tapi kamu kini dibakar semangat!\n🔥 Status *Balas Dendam* aktif 30 menit: +20% reward semua aksi!\n\n_Saatnya membalas!_`, { parse_mode: "Markdown" });
        } catch {}
      }

    } else {
      // FAIL
      const noJailAndNoFine = insuranceBuff;
      const noJailOnly = !insuranceBuff && (rogueBuff || event.noJailOnFail);

      let fine = randomInt(50, 200);
      if (event.penaltyMultiplier && event.penaltyMultiplier > 1) {
        fine = Math.floor(fine * event.penaltyMultiplier);
        bonuses.push(`${event.emoji} *${event.name}:* hukuman ×${event.penaltyMultiplier}! ☠️`);
      }

      const actualFine = Math.min(fine, player.cash);

      // [ACHIEVEMENT] check for jail count
      const updatedPlayer = { ...player, totalRobFailed: player.totalRobFailed + 1 };
      const { totalGold: achGold, message: achMsg } = await checkAchievements(updatedPlayer, { actionType: "rob" });

      if (noJailAndNoFine) {
        // Insurance: no fine, no jail
        await updatePlayer(telegramId, { lastRob: new Date(), totalRobFailed: player.totalRobFailed + 1 });
        let txt = `🚔 *PERAMPOKAN GAGAL!*\n\nKamu gagal merampok *${target.characterName}*!\n\n🛡️ *Asuransi aktif!* Kamu tidak rugi uang dan tidak masuk penjara!\n\n_Beruntung punya asuransi!_ 😅`;
        if (achMsg) txt += `\n${achMsg}`;
        await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
        if (achGold > 0) {
          await updatePlayer(telegramId, { cash: player.cash + achGold });
          await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
        }
      } else if (noJailOnly) {
        await updatePlayer(telegramId, { cash: player.cash - actualFine, lastRob: new Date(), totalRobFailed: player.totalRobFailed + 1 });
        await addTransaction(player.id, "jail_fine", -actualFine, `Denda perampokan gagal`);
        if (achGold > 0) {
          await updatePlayer(telegramId, { cash: player.cash - actualFine + achGold });
          await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
        }
        const reason = rogueBuff ? "Skill *Kabur* aktif" : `Event *${event.name}*`;
        let txt = `🚔 *PERAMPOKAN GAGAL!*\n\nKamu gagal merampok *${target.characterName}*!\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n✅ ${reason} — kamu TIDAK masuk penjara!`;
        if (bonuses.length > 0) txt += `\n\n${bonuses.join("\n")}`;
        if (achMsg) txt += `\n${achMsg}`;
        await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
      } else {
        const jailDur = event.penaltyMultiplier ? Math.floor(JAIL_DURATION_MS * event.penaltyMultiplier) : JAIL_DURATION_MS;
        await updatePlayer(telegramId, {
          cash: player.cash - actualFine,
          lastRob: new Date(),
          totalRobFailed: player.totalRobFailed + 1,
          isInJail: true,
          jailUntil: new Date(Date.now() + jailDur),
        });
        await addTransaction(player.id, "jail_fine", -actualFine, `Denda perampokan gagal`);
        if (achGold > 0) {
          await updatePlayer(telegramId, { cash: player.cash - actualFine + achGold });
          await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
        }
        let txt = `🚔 *PERAMPOKAN GAGAL! TERTANGKAP!*\n\nKamu gagal merampok *${target.characterName}*!\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n🔒 Masuk penjara selama *${formatCooldown(jailDur)}*\n\n💡 Rogue? Gunakan /skill untuk kabur!`;
        if (bonuses.length > 0) txt += `\n\n${bonuses.join("\n")}`;
        if (achMsg) txt += `\n${achMsg}`;
        await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
      }
    }

  } catch (err) {
    logger.error({ err, telegramId }, "[ROB] Unhandled error");
    await bot.sendMessage(chatId, `⚠️ Terjadi error saat merampok. Coba lagi sebentar!`).catch(() => {});
  }
}
