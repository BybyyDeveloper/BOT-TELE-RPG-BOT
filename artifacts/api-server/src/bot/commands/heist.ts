import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { HEIST_COOLDOWN_MS, HEIST_SUCCESS_CHANCE, JAIL_DURATION_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent, getEffectiveCooldown } from "../events.js";
import { rollMiniEvent } from "../mini-events.js";
import { applyStatusToReward, applyStatusToSuccess, formatStatuses } from "../player-status.js";
import { checkAchievements } from "../achievements.js";
import { logger } from "../../lib/logger.js";

const HEIST_TARGETS = [
  { name: "Kedai Roti",       emoji: "🍞", minLoot: 300,  maxLoot: 800,   difficulty: "Mudah" },
  { name: "Toko Senjata",     emoji: "🗡️", minLoot: 500,  maxLoot: 1200,  difficulty: "Sedang" },
  { name: "Gudang Pedagang",  emoji: "📦", minLoot: 800,  maxLoot: 2000,  difficulty: "Sulit" },
  { name: "Bank Kerajaan",    emoji: "🏦", minLoot: 1500, maxLoot: 5000,  difficulty: "Sangat Sulit" },
  { name: "Istana Raja",      emoji: "👑", minLoot: 3000, maxLoot: 10000, difficulty: "Mustahil" },
];

export async function handleHeist(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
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
        await bot.sendMessage(chatId, `🔒 Kamu masih dalam penjara!\n⏳ Bebas dalam: *${formatCooldown(jailTimeLeft)}*`, { parse_mode: "Markdown" });
        return;
      }
      await updatePlayer(telegramId, { isInJail: false, jailUntil: null });
    }

    const effectiveCooldown = getEffectiveCooldown(HEIST_COOLDOWN_MS);
    if (player.lastHeist) {
      const timeSince = Date.now() - player.lastHeist.getTime();
      if (timeSince < effectiveCooldown) {
        const remaining = effectiveCooldown - timeSince;
        await bot.sendMessage(chatId, `⏳ Kamu masih dalam pengejaran!\n\nTunggu *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
        return;
      }
    }

    const event = getCurrentEvent();

    const targetIndex = args[0] ? parseInt(args[0]) - 1 : Math.floor(Math.random() * HEIST_TARGETS.length);
    const heistTarget = HEIST_TARGETS[Math.min(Math.max(0, targetIndex), HEIST_TARGETS.length - 1)] ?? HEIST_TARGETS[0]!;

    // Read buffs before consuming
    const heistMasterBuff = player.activeBuffType === "heist_master_buff"; // +70%
    const heistBuff = player.activeBuffType === "heist_buff";              // +40%
    const rogueBuff = player.activeBuffType === "rogue_buff";              // no jail
    const insuranceBuff = player.activeBuffType === "insurance";           // no jail AND no fine
    const alchDouble = player.activeBuffType === "alch_double";            // 2x loot

    // Consume buffs
    if (heistMasterBuff || heistBuff || rogueBuff || insuranceBuff || alchDouble) {
      await updatePlayer(telegramId, { activeBuffType: null });
    }

    let successChance = HEIST_SUCCESS_CHANCE - (targetIndex * 0.05)
      + (player.characterClass === "rogue" ? 0.1 : 0)
      + (player.level * 0.01);

    if (event.heistBonusChance > 0) successChance += event.heistBonusChance;
    if (heistMasterBuff) successChance += 0.7;
    else if (heistBuff) successChance += 0.4;
    if (event.successBonus) successChance += event.successBonus;
    // Alchemist passive: +5% heist success
    if (player.characterClass === "alchemist") successChance += 0.05;

    successChance = applyStatusToSuccess(telegramId, successChance);
    successChance = Math.max(0.05, Math.min(successChance, 0.95));

    const bonuses: string[] = [];
    if (player.characterClass === "rogue") bonuses.push("🗡️ Passive Rogue: +10% sukses");
    if (player.characterClass === "alchemist") bonuses.push("🧪 Passive Alchemist: +5% sukses");
    if (event.heistBonusChance > 0) bonuses.push(`${event.emoji} Event ${event.name}: +${Math.round(event.heistBonusChance * 100)}% sukses`);
    if (heistMasterBuff) bonuses.push("👑 Heist Master: +70% sukses!");
    else if (heistBuff) bonuses.push("🏴‍☠️ Buff Heist: +40% sukses");
    if (insuranceBuff) bonuses.push("🛡️ Asuransi: jika gagal, tidak rugi & tidak masuk penjara!");
    else if (rogueBuff) bonuses.push("💨 Buff Kabur: bebas penjara jika gagal");
    if (alchDouble) bonuses.push("🧪 Transmutasi: loot 2x jika berhasil!");
    if (event.noJailOnFail) bonuses.push(`🕊️ Event ${event.name}: bebas penjara jika gagal`);
    if (event.successBonus) bonuses.push(`${event.emoji} ${event.name}: +${Math.round(event.successBonus * 100)}% sukses`);
    if (event.crimeMultiplier && event.crimeMultiplier > 1) bonuses.push(`${event.emoji} ${event.name}: loot ×${event.crimeMultiplier} 🌑`);
    if (event.blackMarket) bonuses.push(`${event.emoji} ${event.name}: loot +30% (Pasar Gelap)`);
    if (event.doubleOrNothing) bonuses.push(`🎲 Double or Nothing aktif! (50% 2x, 50% 0)`);
    if (event.cooldownReduction) bonuses.push(`${event.emoji} ${event.name}: cooldown -${Math.round(event.cooldownReduction * 100)}%`);

    const planningMsg = [
      `🔍 *MERENCANAKAN HEIST...*\n\nTarget: ${heistTarget.emoji} *${heistTarget.name}*\nKesulitan: *${heistTarget.difficulty}*\nPeluang Sukses: *${Math.round(successChance * 100)}%*`,
      bonuses.length > 0 ? `\n\n${bonuses.join("\n")}` : "",
      `\n\n_${player.characterName} sedang mengintai target..._`,
    ].join("");

    await bot.sendMessage(chatId, planningMsg, { parse_mode: "Markdown" });
    await new Promise(resolve => setTimeout(resolve, 1500));

    const success = Math.random() < successChance;

    if (success) {
      let loot = randomInt(heistTarget.minLoot, heistTarget.maxLoot);
      if (player.characterClass === "rogue") loot = Math.floor(loot * 1.1);

      // Alchemist passive: 20% chance 1.5x bonus
      if (player.characterClass === "alchemist" && !alchDouble && Math.random() < 0.20) {
        loot = Math.floor(loot * 1.5);
        bonuses.push("🧪 *Alkimia berhasil!* (+50% loot bonus)");
      }

      if (alchDouble) loot = Math.floor(loot * 2);
      if (event.crimeMultiplier && event.crimeMultiplier > 1) loot = Math.floor(loot * event.crimeMultiplier);
      if (event.blackMarket) loot = Math.floor(loot * 1.3);

      const { amount: afterStatus, modifiers: statusMods } = applyStatusToReward(telegramId, loot);
      loot = afterStatus;
      bonuses.push(...statusMods);

      let doubleOrNothingMsg: string | null = null;
      if (event.doubleOrNothing) {
        if (Math.random() < 0.5) {
          loot = loot * 2;
          doubleOrNothingMsg = `🎲 *Double or Nothing: DOUBLE!* (loot 2x!)`;
        } else {
          loot = 0;
          doubleOrNothingMsg = `🎲 *Double or Nothing: NOTHING!* (loot 0)`;
        }
      }

      const expGain = Math.floor((50 + (targetIndex * 20)) * event.expMultiplier);

      await updatePlayer(telegramId, { cash: player.cash + loot, lastHeist: new Date() });
      await addTransaction(player.id, "heist_success", loot, `Heist ${heistTarget.name}`);
      const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

      const mini = rollMiniEvent(telegramId, player.characterName, "heist", player.cash + loot);
      if (mini.triggered && mini.goldDelta !== 0) {
        await updatePlayer(telegramId, { cash: player.cash + loot + mini.goldDelta });
        await addTransaction(player.id, mini.goldDelta > 0 ? "mini_event_bonus" : "mini_event_loss", mini.goldDelta, `Mini event heist`);
      }

      const updatedPlayer = { ...player, cash: player.cash + loot, level: newLevel };
      const { totalGold: achGold, message: achMsg } = await checkAchievements(updatedPlayer, { actionType: "heist", levelReached: newLevel });
      if (achGold > 0) {
        await updatePlayer(telegramId, { cash: player.cash + loot + (mini.goldDelta ?? 0) + achGold });
        await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
      }

      const cooldownLabel = event.cooldownReduction ? `${Math.round(effectiveCooldown / 3_600_000)}j` : "2 jam";

      let text = `🎰 *HEIST BERHASIL!*\n\n${heistTarget.emoji} Target: *${heistTarget.name}*\n\n`;
      text += `💰 Rampasan: *+${loot.toLocaleString()} Emas*\n`;
      text += `⚡ EXP: *+${expGain}*\n`;
      text += `💼 Total Cash: *${(player.cash + loot).toLocaleString()} Emas*`;
      if (bonuses.length > 0) text += `\n\n${bonuses.join("\n")}`;
      if (doubleOrNothingMsg) text += `\n${doubleOrNothingMsg}`;

      const statusStr = formatStatuses(telegramId);
      if (statusStr) text += `\n\n🔮 *Status aktif:* ${statusStr}`;

      text += `\n\n_${player.characterName} berhasil kabur tanpa jejak!_ 🏃‍♂️\n⏰ Heist lagi dalam ${cooldownLabel}`;
      if (leveled) text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}!`;
      if (mini.triggered) text += `\n\n${mini.message}`;
      if (achMsg) text += `\n${achMsg}`;

      await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });

    } else {
      // FAIL: insurance = no jail AND no fine; rogueBuff = no jail only
      const noJailAndNoFine = insuranceBuff;
      const noJailOnly = !insuranceBuff && (rogueBuff || event.noJailOnFail);

      let fine = randomInt(100, 300) * (targetIndex + 1);
      if (event.penaltyMultiplier && event.penaltyMultiplier > 1) fine = Math.floor(fine * event.penaltyMultiplier);

      const actualFine = Math.min(fine, player.cash);

      if (noJailAndNoFine) {
        // Insurance: no fine, no jail
        await updatePlayer(telegramId, { lastHeist: new Date() });
        await bot.sendMessage(chatId, `🚨 *HEIST GAGAL!*\n\n${heistTarget.emoji} Target: *${heistTarget.name}*\n\n🛡️ *Asuransi aktif!* Kamu tidak rugi uang dan tidak masuk penjara!\n\n_Beruntung punya asuransi!_ 😅`, { parse_mode: "Markdown" });
      } else if (noJailOnly) {
        await updatePlayer(telegramId, { cash: player.cash - actualFine, lastHeist: new Date() });
        await addTransaction(player.id, "jail_fine", -actualFine, `Denda heist ${heistTarget.name} gagal (no jail)`);
        const reason = rogueBuff ? "Buff *Kabur* aktif" : `Event *${event.name}*`;
        let txt = `🚨 *HEIST GAGAL!*\n\n${heistTarget.emoji} Target: *${heistTarget.name}*\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n✅ ${reason} — kamu TIDAK masuk penjara!\n\n_Lebih hati-hati lain kali!_ 😓`;
        if (event.penaltyMultiplier && event.penaltyMultiplier > 1) txt += `\n☠️ Denda 2x karena ${event.name}!`;
        await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
      } else {
        const baseDur = JAIL_DURATION_MS * (1 + targetIndex * 0.5);
        const jailDuration = event.penaltyMultiplier ? Math.floor(baseDur * event.penaltyMultiplier) : baseDur;
        const jailUntil = new Date(Date.now() + jailDuration);
        await updatePlayer(telegramId, { cash: player.cash - actualFine, lastHeist: new Date(), isInJail: true, jailUntil });
        await addTransaction(player.id, "jail_fine", -actualFine, `Denda heist ${heistTarget.name} gagal`);
        let txt = `🚨 *HEIST GAGAL! TERTANGKAP!*\n\n${heistTarget.emoji} Target: *${heistTarget.name}*\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n🔒 Masuk penjara: *${formatCooldown(jailDuration)}*\n\n_Lebih hati-hati lain kali!_ 😓`;
        if (event.penaltyMultiplier && event.penaltyMultiplier > 1) txt += `\n\n☠️ *${event.name}:* hukuman ×${event.penaltyMultiplier}!`;
        await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
      }
    }

  } catch (err) {
    logger.error({ err, telegramId }, "[HEIST] Unhandled error");
    await bot.sendMessage(chatId, `⚠️ Terjadi error saat heist. Coba lagi sebentar!`).catch(() => {});
  }
}

export async function handleHeistMenu(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const event = getCurrentEvent();

  let text = `🏴‍☠️ *PILIH TARGET HEIST*\n\nGunakan \`/heist [nomor]\` untuk memilih target:\n\n`;
  HEIST_TARGETS.forEach((t, i) => {
    text += `*${i + 1}.* ${t.emoji} ${t.name}\n`;
    text += `   💰 Rampasan: ${t.minLoot.toLocaleString()}-${t.maxLoot.toLocaleString()} Emas\n`;
    text += `   ⚠️ Kesulitan: ${t.difficulty}\n\n`;
  });
  text += `💡 Kelas *Rogue* punya bonus +10% peluang sukses!\n`;
  text += `💡 Kelas *Alchemist* punya +5% sukses dan passive 1.5x loot!\n`;
  if (event.heistBonusChance > 0) text += `${event.emoji} Event *${event.name}*: +${Math.round(event.heistBonusChance * 100)}% bonus sukses!\n`;
  if (event.crimeMultiplier && event.crimeMultiplier > 1) text += `${event.emoji} *${event.name}:* loot ×${event.crimeMultiplier}!\n`;
  if (event.blackMarket) text += `${event.emoji} *${event.name}:* loot +30% (Pasar Gelap)!\n`;
  if (event.doubleOrNothing) text += `🎲 *Double or Nothing:* 50% dapat 2x loot, 50% dapat 0!\n`;
  text += `\n🏪 Buff di /toko: +40% (buff_heist), +70% (heist_master), Asuransi (insurance)`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
