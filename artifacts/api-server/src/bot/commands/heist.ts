import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction, giveExpAndLevel } from "../db.js";
import { HEIST_COOLDOWN_MS, HEIST_SUCCESS_CHANCE, JAIL_DURATION_MS, randomInt, formatCooldown } from "../constants.js";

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

  if (player.lastHeist) {
    const timeSince = Date.now() - player.lastHeist.getTime();
    if (timeSince < HEIST_COOLDOWN_MS) {
      const remaining = HEIST_COOLDOWN_MS - timeSince;
      await bot.sendMessage(chatId, `⏳ Kamu masih dalam pengejaran!\n\nTunggu *${formatCooldown(remaining)}* lagi.`, { parse_mode: "Markdown" });
      return;
    }
  }

  const targetIndex = args[0] ? parseInt(args[0]) - 1 : Math.floor(Math.random() * HEIST_TARGETS.length);
  const heistTarget = HEIST_TARGETS[Math.min(Math.max(0, targetIndex), HEIST_TARGETS.length - 1)] ?? HEIST_TARGETS[0]!;

  const successChance = HEIST_SUCCESS_CHANCE - (targetIndex * 0.05) + (player.characterClass === "rogue" ? 0.1 : 0) + (player.level * 0.01);
  const success = Math.random() < Math.max(0.05, successChance);

  const planningMessages = [
    `🔍 *MERENCANAKAN HEIST...*\n\nTarget: ${heistTarget.emoji} *${heistTarget.name}*\nKesulitan: *${heistTarget.difficulty}*\nPerluang Sukses: *${Math.round(successChance * 100)}%*\n\n_${player.characterName} sedang mengintai target..._`,
  ];

  await bot.sendMessage(chatId, planningMessages[0]!, { parse_mode: "Markdown" });

  await new Promise(resolve => setTimeout(resolve, 1500));

  if (success) {
    const loot = randomInt(heistTarget.minLoot, heistTarget.maxLoot);
    const expGain = 50 + (targetIndex * 20);

    await updatePlayer(telegramId, {
      cash: player.cash + loot,
      lastHeist: new Date(),
    });

    await addTransaction(player.id, "heist_success", loot, `Heist ${heistTarget.name}`);
    const { leveled, newLevel } = await giveExpAndLevel(telegramId, expGain);

    let text = `
🎰 *HEIST BERHASIL!* 

${heistTarget.emoji} Target: *${heistTarget.name}*

💰 Rampasan: *+${loot.toLocaleString()} Emas*
⚡ EXP: *+${expGain}*
💼 Total Cash: *${(player.cash + loot).toLocaleString()} Emas*

_${player.characterName} berhasil kabur tanpa jejak!_ 🏃‍♂️

⏰ Heist lagi dalam 2 jam
    `;

    if (leveled) {
      text += `\n\n🎉 *LEVEL UP!* Sekarang Level ${newLevel}!`;
    }

    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });

  } else {
    const jailDuration = JAIL_DURATION_MS * (1 + targetIndex * 0.5);
    const jailUntil = new Date(Date.now() + jailDuration);
    const fine = randomInt(100, 500) * (targetIndex + 1);
    const actualFine = Math.min(fine, player.cash);

    await updatePlayer(telegramId, {
      cash: player.cash - actualFine,
      lastHeist: new Date(),
      isInJail: true,
      jailUntil,
    });

    await addTransaction(player.id, "jail_fine", -actualFine, `Denda heist ${heistTarget.name} gagal`);

    await bot.sendMessage(
      chatId,
      `🚨 *HEIST GAGAL! TERTANGKAP!*\n\n${heistTarget.emoji} Target: *${heistTarget.name}*\n\n💸 Denda: *${actualFine.toLocaleString()} Emas*\n🔒 Masuk penjara: *${formatCooldown(jailDuration)}*\n\n_Lebih hati-hati lain kali!_ 😓`,
      { parse_mode: "Markdown" }
    );
  }
}

export async function handleHeistMenu(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;

  let text = `🏴‍☠️ *PILIH TARGET HEIST*\n\nGunakan /heist nomor untuk memilih target:\n\n`;
  HEIST_TARGETS.forEach((t, i) => {
    text += `*${i + 1}.* ${t.emoji} ${t.name}\n`;
    text += `   💰 Rampasan: ${t.minLoot.toLocaleString()}-${t.maxLoot.toLocaleString()} Emas\n`;
    text += `   ⚠️ Kesulitan: ${t.difficulty}\n\n`;
  });
  text += `💡 Kelas *Rogue* punya bonus +10% peluang sukses!`;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}
