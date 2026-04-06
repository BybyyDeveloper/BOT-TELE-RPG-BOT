import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction } from "../db.js";
import { CLASSES } from "../constants.js";
import { logger } from "../../lib/logger.js";

export const STORE_ITEMS = [
  {
    id: "rename",
    name: "🏷️ Ganti Nama",
    description: "Ganti nama karaktermu (2-20 karakter)",
    price: 10000,
    usage: "/beli rename NamaBaru",
  },
  {
    id: "kelas",
    name: "⚗️ Ganti Kelas",
    description: "Pindah kelas: warrior / mage / rogue / cleric. Stat disesuaikan level.",
    price: 100000,
    usage: "/beli kelas mage",
  },
  {
    id: "buff_kerja",
    name: "💼 Buff Kerja (1x)",
    description: "Upah /kerja berikutnya 2.5x lipat",
    price: 500,
    usage: "/beli buff_kerja",
  },
  {
    id: "buff_rampok",
    name: "🗡️ Buff Kabur (1x)",
    description: "Tidak masuk penjara jika /rampok atau /heist berikutnya gagal",
    price: 500,
    usage: "/beli buff_rampok",
  },
  {
    id: "buff_heist",
    name: "🏴‍☠️ Buff Heist (1x)",
    description: "+40% peluang sukses /heist berikutnya",
    price: 800,
    usage: "/beli buff_heist",
  },
  {
    id: "buff_hp",
    name: "❤️ Pulihkan HP",
    description: "Restore HP ke maksimum seketika",
    price: 300,
    usage: "/beli buff_hp",
  },
  {
    id: "buff_gamble",
    name: "🎰 Buff Judi (1x)",
    description: "Kemenangan judi berikutnya 2x lipat",
    price: 600,
    usage: "/beli buff_gamble",
  },
];

export async function handleStore(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  let text = `🏪 *TOKO KERAJAAN*\n\n💰 Cash kamu: *${player.cash.toLocaleString()} Emas*\n\n`;
  text += `Gunakan \`/beli [id] [arg]\` untuk membeli.\n\n`;

  for (const item of STORE_ITEMS) {
    const canAfford = player.cash >= item.price;
    text += `${canAfford ? "✅" : "❌"} *${item.id}* — ${item.name}\n`;
    text += `   💰 *${item.price.toLocaleString()} Emas* | ${item.description}\n`;
    text += `   📌 \`${item.usage}\`\n\n`;
  }

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

export async function handleBuy(bot: TelegramBot, msg: TelegramBot.Message, args: string[]) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!`);
    return;
  }

  const itemId = args[0]?.toLowerCase();
  if (!itemId) {
    await bot.sendMessage(chatId, `❌ Masukkan ID item!\n\nGunakan /toko untuk melihat daftar.`);
    return;
  }

  const item = STORE_ITEMS.find(i => i.id === itemId);
  if (!item) {
    await bot.sendMessage(chatId, `❌ Item *${itemId}* tidak ditemukan!\n\nGunakan /toko untuk melihat daftar.`, { parse_mode: "Markdown" });
    return;
  }

  if (player.cash < item.price) {
    const kurang = item.price - player.cash;
    await bot.sendMessage(
      chatId,
      `❌ *Cash tidak cukup!*\n\n💰 Harga: *${item.price.toLocaleString()} Emas*\n💼 Cash kamu: *${player.cash.toLocaleString()} Emas*\n📉 Kurang: *${kurang.toLocaleString()} Emas*`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === RENAME ===
  if (itemId === "rename") {
    const newName = args.slice(1).join(" ").trim();
    if (!newName || newName.length < 2 || newName.length > 20) {
      await bot.sendMessage(chatId, `❌ Nama tidak valid! Harus 2-20 karakter.\n\nContoh: \`/beli rename NamaBaru\``, { parse_mode: "Markdown" });
      return;
    }
    // Check for invalid chars
    if (!/^[a-zA-Z0-9_ ]+$/.test(newName)) {
      await bot.sendMessage(chatId, `❌ Nama hanya boleh huruf, angka, spasi, dan underscore!`);
      return;
    }
    const oldName = player.characterName;
    await updatePlayer(telegramId, { cash: player.cash - item.price, characterName: newName });
    await addTransaction(player.id, "store_rename", -item.price, `Ganti nama: ${oldName} → ${newName}`);
    logger.info({ telegramId, oldName, newName }, "[STORE] Player renamed character");
    await bot.sendMessage(
      chatId,
      `✅ *NAMA BERHASIL DIGANTI!*\n\n🏷️ Nama baru: *${newName}*\n💰 Dibayar: *${item.price.toLocaleString()} Emas*\n💼 Sisa Cash: *${(player.cash - item.price).toLocaleString()} Emas*`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === GANTI KELAS ===
  if (itemId === "kelas") {
    const newClass = args[1]?.toLowerCase().trim();
    const validClasses = Object.keys(CLASSES);
    if (!newClass || !validClasses.includes(newClass)) {
      await bot.sendMessage(
        chatId,
        `❌ Kelas tidak valid!\n\nKelas tersedia: *${validClasses.join(", ")}*\n\nContoh: \`/beli kelas mage\``,
        { parse_mode: "Markdown" }
      );
      return;
    }
    if (player.characterClass === newClass) {
      await bot.sendMessage(chatId, `❌ Kamu sudah kelas *${newClass}*!`, { parse_mode: "Markdown" });
      return;
    }
    const classData = CLASSES[newClass as keyof typeof CLASSES]!;
    const oldClass = player.characterClass;
    const newHp = classData.hp + (player.level - 1) * 10;
    const newAtk = classData.attack + (player.level - 1) * 2;
    const newDef = classData.defense + (player.level - 1) * 1;
    await updatePlayer(telegramId, {
      cash: player.cash - item.price,
      characterClass: newClass,
      hp: newHp,
      maxHp: newHp,
      attack: newAtk,
      defense: newDef,
      activeBuffType: null,
    });
    await addTransaction(player.id, "store_class_change", -item.price, `Ganti kelas: ${oldClass} → ${newClass}`);
    logger.info({ telegramId, oldClass, newClass }, "[STORE] Player changed class");
    await bot.sendMessage(
      chatId,
      `✅ *KELAS BERHASIL DIGANTI!*\n\n${classData.emoji} Kelas baru: *${classData.name}*\n💰 Dibayar: *${item.price.toLocaleString()} Emas*\n\n❤️ HP: *${newHp}/${newHp}*\n⚔️ ATK: *${newAtk}*\n🛡️ DEF: *${newDef}*\n\n_Stat disesuaikan dengan Level ${player.level}._`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === BUFF KERJA ===
  if (itemId === "buff_kerja") {
    if (player.activeBuffType) {
      await bot.sendMessage(chatId, `⚠️ Kamu sudah punya buff aktif (*${player.activeBuffType}*)!\nGunakan atau tunggu hingga buff selesai sebelum beli baru.`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { cash: player.cash - item.price, activeBuffType: "mage_buff" });
    await addTransaction(player.id, "store_buff", -item.price, "Beli Buff Kerja 2.5x (store)");
    await bot.sendMessage(
      chatId,
      `✅ *BUFF KERJA AKTIF!*\n\n💼 /kerja berikutnya menghasilkan *2.5x lipat* upah normal!\n💰 Dibayar: *${item.price.toLocaleString()} Emas*\n\n_Gunakan /kerja untuk menikmati buff._`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === BUFF RAMPOK/KABUR ===
  if (itemId === "buff_rampok") {
    if (player.activeBuffType) {
      await bot.sendMessage(chatId, `⚠️ Kamu sudah punya buff aktif (*${player.activeBuffType}*)!\nGunakan dulu sebelum beli baru.`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { cash: player.cash - item.price, activeBuffType: "rogue_buff" });
    await addTransaction(player.id, "store_buff", -item.price, "Beli Buff Kabur (store)");
    await bot.sendMessage(
      chatId,
      `✅ *BUFF KABUR AKTIF!*\n\n🗡️ Jika /rampok atau /heist berikutnya gagal, kamu *tidak akan masuk penjara!*\n💰 Dibayar: *${item.price.toLocaleString()} Emas*`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === BUFF HEIST ===
  if (itemId === "buff_heist") {
    if (player.activeBuffType) {
      await bot.sendMessage(chatId, `⚠️ Kamu sudah punya buff aktif (*${player.activeBuffType}*)!\nGunakan dulu sebelum beli baru.`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { cash: player.cash - item.price, activeBuffType: "heist_buff" });
    await addTransaction(player.id, "store_buff", -item.price, "Beli Buff Heist +40% (store)");
    await bot.sendMessage(
      chatId,
      `✅ *BUFF HEIST AKTIF!*\n\n🏴‍☠️ /heist berikutnya mendapat *+40% peluang sukses!*\n💰 Dibayar: *${item.price.toLocaleString()} Emas*\n\n_Gunakan /heist untuk menikmati buff._`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === BUFF HP ===
  if (itemId === "buff_hp") {
    if (player.hp >= player.maxHp) {
      await bot.sendMessage(chatId, `⚠️ HP kamu sudah penuh! *(${player.hp}/${player.maxHp})*`, { parse_mode: "Markdown" });
      return;
    }
    const restored = player.maxHp - player.hp;
    await updatePlayer(telegramId, { cash: player.cash - item.price, hp: player.maxHp });
    await addTransaction(player.id, "store_buff", -item.price, "Beli Pulihkan HP (store)");
    await bot.sendMessage(
      chatId,
      `✅ *HP DIPULIHKAN!*\n\n❤️ HP kamu: *${player.maxHp}/${player.maxHp}* *(+${restored})*\n💰 Dibayar: *${item.price.toLocaleString()} Emas*`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  // === BUFF GAMBLE ===
  if (itemId === "buff_gamble") {
    if (player.activeBuffType) {
      await bot.sendMessage(chatId, `⚠️ Kamu sudah punya buff aktif (*${player.activeBuffType}*)!\nGunakan dulu sebelum beli baru.`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { cash: player.cash - item.price, activeBuffType: "cleric_buff" });
    await addTransaction(player.id, "store_buff", -item.price, "Beli Buff Judi 2x (store)");
    await bot.sendMessage(
      chatId,
      `✅ *BUFF JUDI AKTIF!*\n\n🎰 Kemenangan judi berikutnya *2x lipat!*\n💰 Dibayar: *${item.price.toLocaleString()} Emas*\n\n_Berlaku untuk /coinflip, /dadu, /slot, atau /tebak._`,
      { parse_mode: "Markdown" }
    );
    return;
  }
}
