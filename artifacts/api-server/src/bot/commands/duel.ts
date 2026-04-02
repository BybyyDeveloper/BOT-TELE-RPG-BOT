import TelegramBot from "node-telegram-bot-api";
import { getPlayer, getAllPlayers, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { DUEL_COOLDOWN_MS, randomInt, formatCooldown } from "../constants.js";
import { getCurrentEvent } from "../events.js";
import type { Player } from "@workspace/db";

export async function handleDuel(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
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

  if (player.lastDuel) {
    const timeSince = Date.now() - player.lastDuel.getTime();
    if (timeSince < DUEL_COOLDOWN_MS) {
      const remaining = DUEL_COOLDOWN_MS - timeSince;
      await bot.sendMessage(chatId, `⏳ Kamu masih kelelahan dari duel terakhir!\n\nTunggu *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
      return;
    }
  }

  const allPlayers = await getAllPlayers();
  const targets = allPlayers.filter(p => p.telegramId !== telegramId && !p.isInJail);

  if (targets.length === 0) {
    await bot.sendMessage(chatId, `😔 Tidak ada lawan yang bisa diajak duel sekarang!`);
    return;
  }

  let target: Player;
  if (args[0]) {
    const found = targets.find(p => p.characterName.toLowerCase() === args[0]!.toLowerCase());
    if (!found) {
      await bot.sendMessage(chatId, `❌ Pemain *${args[0]}* tidak ditemukan atau sedang dalam penjara!`, { parse_mode: "Markdown" });
      return;
    }
    target = found;
  } else {
    target = targets[Math.floor(Math.random() * targets.length)]!;
  }

  const event = getCurrentEvent();
  const bonuses: string[] = [];

  // Warrior skill buff: +80% ATK
  const warriorBuff = player.activeBuffType === "warrior_buff";
  if (warriorBuff) {
    await updatePlayer(telegramId, { activeBuffType: null });
    bonuses.push("⚔️ *Serangan Brutal aktif!* (+80% ATK)");
  }

  // Cleric passive: recover 30% HP before duel
  let effectivePlayerHp = player.maxHp;
  if (player.characterClass === "cleric") {
    effectivePlayerHp = Math.min(player.maxHp, Math.floor(player.maxHp * 1.3));
    bonuses.push("✨ *Passive Cleric:* HP efektif +30% sebelum duel");
  }

  // Warrior passive: +30% defense
  const playerDefense = player.characterClass === "warrior"
    ? Math.floor(player.defense * 1.3)
    : player.defense;
  if (player.characterClass === "warrior") bonuses.push("⚔️ *Passive Warrior:* DEF +30% dalam duel");

  // Calculate power
  let playerAtk = player.attack;
  if (warriorBuff) playerAtk = Math.floor(playerAtk * 1.8);

  const playerPower = playerAtk + randomInt(1, 20) + (player.level * 2);
  const targetPower = target.attack + randomInt(1, 20) + (target.level * 2);
  const playerWins = playerPower > targetPower;

  const winner = playerWins ? player : target;
  const loser = playerWins ? target : player;

  let betAmount = Math.min(randomInt(100, 500), Math.floor(player.cash * 0.3), Math.floor(target.cash * 0.3));
  if (betAmount < 50) betAmount = Math.min(50, player.cash, target.cash);

  if (event.duelRewardMultiplier > 1) {
    betAmount = Math.floor(betAmount * event.duelRewardMultiplier);
    bonuses.push(`${event.emoji} *Event ${event.name}:* hadiah x${event.duelRewardMultiplier}`);
  }

  const rounds = simulateBattle(
    { characterName: player.characterName, attack: playerAtk, defense: playerDefense, maxHp: effectivePlayerHp },
    { characterName: target.characterName, attack: target.attack, defense: target.defense, maxHp: target.maxHp }
  );

  const expWin = Math.floor(50 * event.expMultiplier);
  const expLose = Math.floor(15 * event.expMultiplier);

  await updatePlayer(telegramId, {
    cash: playerWins ? player.cash + betAmount : Math.max(0, player.cash - betAmount),
    lastDuel: new Date(),
  });
  await updatePlayer(target.telegramId, {
    cash: playerWins ? Math.max(0, target.cash - betAmount) : target.cash + betAmount,
  });

  if (playerWins) {
    await addTransaction(player.id, "duel_win", betAmount, `Menang duel vs ${target.characterName}`);
    await addTransaction(target.id, "duel_loss", -betAmount, `Kalah duel vs ${player.characterName}`);
  } else {
    await addTransaction(player.id, "duel_loss", -betAmount, `Kalah duel vs ${target.characterName}`);
    await addTransaction(target.id, "duel_win", betAmount, `Menang duel vs ${player.characterName}`);
  }

  const { leveled, newLevel } = await giveExpAndLevel(playerWins ? telegramId : target.telegramId, expWin);
  await giveExpAndLevel(playerWins ? target.telegramId : telegramId, expLose);

  let text = `⚔️ *DUEL: ${player.characterName} vs ${target.characterName}*\n${rounds}\n\n`;
  text += `🏆 *PEMENANG: ${winner.characterName}!*\n`;
  text += `💰 Hadiah: *${betAmount.toLocaleString()} Emas*\n`;
  text += `😔 ${loser.characterName} kehilangan *${betAmount.toLocaleString()} Emas*`;
  if (bonuses.length > 0) text += `\n\n${bonuses.join("\n")}`;
  if (leveled) text += `\n\n🎉 *LEVEL UP!* ${winner.characterName} naik ke Level ${newLevel}!`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });

  try {
    await bot.sendMessage(
      target.telegramId,
      `⚔️ *KAMU DITANTANG DUEL!*\n\n${player.characterName} menantangmu!\n\n${playerWins ? `😔 Kamu KALAH, kehilangan *${betAmount.toLocaleString()} Emas*` : `🏆 Kamu MENANG, dapat *${betAmount.toLocaleString()} Emas*`}`,
      { parse_mode: "Markdown" }
    );
  } catch {}
}

function simulateBattle(
  player: { characterName: string; attack: number; defense: number; maxHp: number },
  target: { characterName: string; attack: number; defense: number; maxHp: number }
): string {
  let pHp = player.maxHp;
  let tHp = target.maxHp;
  let log = "";
  let round = 1;

  while (pHp > 0 && tHp > 0 && round <= 5) {
    const pDmg = Math.max(1, player.attack - target.defense + randomInt(-3, 5));
    const tDmg = Math.max(1, target.attack - player.defense + randomInt(-3, 5));
    tHp -= pDmg;
    pHp -= tDmg;
    log += `\nRonde ${round}: ${player.characterName} ⚔️ *${pDmg}* dmg | ${target.characterName} ⚔️ *${tDmg}* dmg`;
    round++;
  }

  return log;
}
