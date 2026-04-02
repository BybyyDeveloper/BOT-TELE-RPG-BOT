import TelegramBot from "node-telegram-bot-api";
import { getPlayer, getAllPlayers, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { ROB_COOLDOWN_MS, ROB_SUCCESS_CHANCE, JAIL_DURATION_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent } from "../events.js";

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

  if (player.lastRob) {
    const timeSinceRob = Date.now() - player.lastRob.getTime();
    if (timeSinceRob < ROB_COOLDOWN_MS) {
      const remaining = ROB_COOLDOWN_MS - timeSinceRob;
      await bot.sendMessage(chatId, `⏳ Kamu masih dalam masa pengejaran!\n\nTunggu *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
      return;
    }
  }

  const event = getCurrentEvent();
  const allPlayers = await getAllPlayers();

  // Warrior passive: harder to be robbed (less loot stolen from warriors)
  const targets = allPlayers.filter(p =>
    p.telegramId !== telegramId &&
    !p.isInJail &&
    p.cash >= 50
  );

  if (targets.length === 0) {
    await bot.sendMessage(chatId, `😔 Tidak ada target yang bisa dirampok sekarang.`);
    return;
  }

  const target = targets[Math.floor(Math.random() * targets.length)]!;

  // Rogue skill buff: no jail on fail
  const rogueBuff = player.activeBuffType === "rogue_buff";
  if (rogueBuff) await updatePlayer(telegramId, { activeBuffType: null });

  // Calculate success chance
  let successChance = ROB_SUCCESS_CHANCE;
  if (player.characterClass === "rogue") successChance += 0.15;  // Rogue passive
  if (event.robBonusChance > 0) successChance += event.robBonusChance;

  const bonuses: string[] = [];
  if (player.characterClass === "rogue") bonuses.push("🗡️ Passive Rogue: +15% sukses");
  if (event.robBonusChance > 0) bonuses.push(`${event.emoji} Event ${event.name}: +${Math.round(event.robBonusChance * 100)}% sukses`);
  if (rogueBuff) bonuses.push("💨 Skill Kabur: bebas penjara jika gagal");

  const success = Math.random() < Math.min(successChance, 0.9);

  if (success) {
    // Warrior passive: target loses 30% less if warrior
    let lootMin = target.cash * 0.1;
    let lootMax = target.cash * 0.4;
    if (target.characterClass === "warrior") {
      lootMin *= 0.7;
      lootMax *= 0.7;
    }

    let stolenAmount = randomInt(Math.floor(lootMin), Math.floor(lootMax));

    // Rogue passive: +20% loot
    if (player.characterClass === "rogue") stolenAmount = Math.floor(stolenAmount * 1.2);
    // Event bonus loot
    if (event.robBonusLoot > 0) stolenAmount = Math.floor(stolenAmount * (1 + event.robBonusLoot));

    const expGain = Math.floor(30 * event.expMultiplier);

    await updatePlayer(telegramId, { cash: player.cash + stolenAmount, lastRob: new Date(), totalRobSuccess: player.totalRobSuccess + 1 });
    await updatePlayer(target.telegramId, { cash: target.cash - stolenAmount });
    await addTransaction(player.id, "rob_success", stolenAmount, `Merampok ${target.characterName}`);
    await addTransaction(target.id, "rob_victim", -stolenAmount, `Dirampok oleh ${player.characterName}`);
    const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

    let text = `🦹 *PERAMPOKAN BERHASIL!*\n\nKamu berhasil merampok *${target.characterName}*!\n\n💰 Hasil: *+${stolenAmount.toLocaleString()} Emas*\n⚡ EXP: *+${expGain}*\n💼 Cash: *${(player.cash + stolenAmount).toLocaleString()} Emas*`;
    if (bonuses.length > 0) text += `\n\n${bonuses.join("\n")}`;
    text += `\n\n⏰ Tunggu 5 menit sebelum merampok lagi`;
    if (leveled) text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}!`;

    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
    try {
      await bot.sendMessage(target.telegramId, `😱 *KAMU DIRAMPOK!*\n\n${player.characterName} merampok kamu!\nKehilangan: *${stolenAmount.toLocaleString()} Emas*\n💼 Sisa Cash: *${(target.cash - stolenAmount).toLocaleString()} Emas*\n\n💡 Simpan uang di bank biar aman!`, { parse_mode: "Markdown" });
    } catch {}
  } else {
    const noJail = rogueBuff || event.noJailOnFail;
    const fine = randomInt(50, 200);
    const actualFine = Math.min(fine, player.cash);

    const updates: Parameters<typeof updatePlayer>[1] = {
      cash: player.cash - actualFine,
      lastRob: new Date(),
      totalRobFailed: player.totalRobFailed + 1,
    };

    if (!noJail) {
      const jailUntil = new Date(Date.now() + JAIL_DURATION_MS);
      updates.isInJail = true;
      updates.jailUntil = jailUntil;
    }

    await updatePlayer(telegramId, updates);
    await addTransaction(player.id, "jail_fine", -actualFine, `Denda perampokan gagal`);

    if (noJail) {
      const reason = rogueBuff ? "Skill *Kabur* aktif" : `Event *${event.name}*`;
      await bot.sendMessage(chatId, `🚔 *PERAMPOKAN GAGAL!*\n\nKamu gagal merampok *${target.characterName}*!\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n✅ ${reason} — kamu TIDAK masuk penjara!`, { parse_mode: "Markdown" });
    } else {
      await bot.sendMessage(chatId, `🚔 *PERAMPOKAN GAGAL! TERTANGKAP!*\n\nKamu gagal merampok *${target.characterName}*!\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n🔒 Masuk penjara selama *15 menit*\n\n💡 Rogue? Gunakan /skill untuk kabur!`, { parse_mode: "Markdown" });
    }
  }
}
