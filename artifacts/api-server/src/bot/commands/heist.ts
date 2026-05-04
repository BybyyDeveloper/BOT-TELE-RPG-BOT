import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { HEIST_COOLDOWN_MS, HEIST_SUCCESS_CHANCE, JAIL_DURATION_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent, getEffectiveCooldown } from "../events.js";
import { rollMiniEvent } from "../mini-events.js";
import { applyStatusToReward, applyStatusToSuccess, formatStatuses } from "../player-status.js";
import { checkAchievements } from "../achievements.js";

const HEIST_TARGETS = [
  { name: "Kedai Roti", emoji: "🍞", minLoot: 300, maxLoot: 800, difficulty: "Mudah" },
  { name: "Toko Senjata", emoji: "🗡️", minLoot: 500, maxLoot: 1200, difficulty: "Sedang" },
  { name: "Gudang Pedagang", emoji: "📦", minLoot: 800, maxLoot: 2000, difficulty: "Sulit" },
  { name: "Bank Kerajaan", emoji: "🏦", minLoot: 1500, maxLoot: 5000, difficulty: "Sangat Sulit" },
  { name: "Istana Raja", emoji: "👑", minLoot: 3000, maxLoot: 10000, difficulty: "Mustahil" },
];

export async function handleHeist(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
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

  const heistBuff = player.activeBuffType === "heist_buff";
  if (heistBuff) await updatePlayer(telegramId, { activeBuffType: null });

  const rogueBuff = player.activeBuffType === "rogue_buff";
  if (rogueBuff && !heistBuff) await updatePlayer(telegramId, { activeBuffType: null });

  let successChance = HEIST_SUCCESS_CHANCE - (targetIndex * 0.05)
    + (player.characterClass === "rogue" ? 0.1 : 0)
    + (player.level * 0.01);

  if (event.heistBonusChance > 0) successChance += event.heistBonusChance;
  if (heistBuff) successChance += 0.4;
  if (event.successBonus) successChance += event.successBonus;

  // [STATUS] Apply player status to success rate
  successChance = applyStatusToSuccess(telegramId, successChance);
  successChance = Math.max(0.05, Math.min(successChance, 0.95));

  const bonuses: string[] = [];
  if (player.characterClass === "rogue") bonuses.push("🗡️ Passive Rogue: +10% sukses");
  if (event.heistBonusChance > 0) bonuses.push(`${event.emoji} Event ${event.name}: +${Math.round(event.heistBonusChance * 100)}% sukses`);
  if (heistBuff) bonuses.push("🏴‍☠️ Buff Heist: +40% sukses (store)");
  if (event.noJailOnFail) bonuses.push(`🕊️ Event ${event.name}: bebas penjara jika gagal`);
  if (rogueBuff) bonuses.push("💨 Buff Kabur: bebas penjara jika gagal");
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

    // [EVENT] blood_moon crime multiplier
    if (event.crimeMultiplier && event.crimeMultiplier > 1) {
      loot = Math.floor(loot * event.crimeMultiplier);
    }

    // [EVENT] black_market +30%
    if (event.blackMarket) {
      loot = Math.floor(loot * 1.3);
    }

    // [STATUS] Apply player status effects to loot
    const { amount: afterStatus, modifiers: statusMods } = applyStatusToReward(telegramId, loot);
    loot = afterStatus;
    bonuses.push(...statusMods);

    // [EVENT] double_or_nothing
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

    let expGain = Math.floor((50 + (targetIndex * 20)) * event.expMultiplier);

    await updatePlayer(telegramId, { cash: player.cash + loot, lastHeist: new Date() });
    await addTransaction(player.id, "heist_success", loot, `Heist ${heistTarget.name}`);
    const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

    // [MINI EVENT] 8% chance on success
    const mini = rollMiniEvent(telegramId, player.characterName, "heist", player.cash + loot);
    if (mini.triggered && mini.goldDelta !== 0) {
      await updatePlayer(telegramId, { cash: player.cash + loot + mini.goldDelta });
      await addTransaction(player.id, mini.goldDelta > 0 ? "mini_event_bonus" : "mini_event_loss", mini.goldDelta, `Mini event heist`);
    }

    // [ACHIEVEMENT] check
    const updatedPlayer = { ...player, cash: player.cash + loot, level: newLevel };
    const { totalGold: achGold, message: achMsg } = checkAchievements(telegramId, updatedPlayer, { actionType: "heist", levelReached: newLevel });
    if (achGold > 0) {
      await updatePlayer(telegramId, { cash: player.cash + loot + (mini.goldDelta ?? 0) + achGold });
      await addTransaction(player.id, "achievement_reward", achGold, `Achievement reward`);
    }

    const cooldownLabel = event.cooldownReduction ? `${Math.round(effectiveCooldown / 3_600_000)}j` : "2 jam";

    let text = `
🎰 *HEIST BERHASIL!*

${heistTarget.emoji} Target: *${heistTarget.name}*

💰 Rampasan: *+${loot.toLocaleString()} Emas*
⚡ EXP: *+${expGain}*
💼 Total Cash: *${(player.cash + loot).toLocaleString()} Emas*
${bonuses.length > 0 ? "\n" + bonuses.join("\n") : ""}
${doubleOrNothingMsg ? doubleOrNothingMsg + "\n" : ""}
_${player.characterName} berhasil kabur tanpa jejak!_ 🏃‍♂️

⏰ Heist lagi dalam ${cooldownLabel}
    `.trim();

    const statusStr = formatStatuses(telegramId);
    if (statusStr) text += `\n\n🔮 *Status aktif:* ${statusStr}`;
    if (leveled) text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}!`;
    if (mini.triggered) text += `\n\n${mini.message}`;
    if (achMsg) text += `\n${achMsg}`;

    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });

  } else {
    const noJail = rogueBuff || event.noJailOnFail;
    let fine = randomInt(100, 300) * (targetIndex + 1);

    // [EVENT] blood_moon: penalty 2x
    if (event.penaltyMultiplier && event.penaltyMultiplier > 1) {
      fine = Math.floor(fine * event.penaltyMultiplier);
    }

    const actualFine = Math.min(fine, player.cash);

    if (noJail) {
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

      await updatePlayer(telegramId, {
        cash: player.cash - actualFine,
        lastHeist: new Date(),
        isInJail: true,
        jailUntil,
      });
      await addTransaction(player.id, "jail_fine", -actualFine, `Denda heist ${heistTarget.name} gagal`);

      let txt = `🚨 *HEIST GAGAL! TERTANGKAP!*\n\n${heistTarget.emoji} Target: *${heistTarget.name}*\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n🔒 Masuk penjara: *${formatCooldown(jailDuration)}*\n\n_Lebih hati-hati lain kali!_ 😓`;
      if (event.penaltyMultiplier && event.penaltyMultiplier > 1) txt += `\n\n☠️ *${event.name}:* hukuman ×${event.penaltyMultiplier}!`;
      await bot.sendMessage(chatId, txt, { parse_mode: "Markdown" });
    }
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
  if (event.heistBonusChance > 0) text += `${event.emoji} Event *${event.name}*: +${Math.round(event.heistBonusChance * 100)}% bonus sukses!\n`;
  if (event.crimeMultiplier && event.crimeMultiplier > 1) text += `${event.emoji} *${event.name}:* loot ×${event.crimeMultiplier}!\n`;
  if (event.blackMarket) text += `${event.emoji} *${event.name}:* loot +30% (Pasar Gelap)!\n`;
  if (event.doubleOrNothing) text += `🎲 *Double or Nothing:* 50% dapat 2x loot, 50% dapat 0!\n`;
  text += `🏴‍☠️ Buff Heist dari toko: +40% sukses (gunakan /toko)`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
