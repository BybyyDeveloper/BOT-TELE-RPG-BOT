import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer, addTransaction } from "../db.js";
import { CLASSES } from "../constants.js";
import { logger } from "../../lib/logger.js";

export const STORE_ITEMS = [
  // === UTILITY ===
  { id: "rename",          name: "🏷️ Ganti Nama",        description: "Ganti nama karaktermu (2-20 karakter)",               price: 10_000,  usage: "/beli rename NamaBaru" },
  { id: "kelas",           name: "⚗️ Ganti Kelas",        description: "Pindah kelas. Stat disesuaikan level.",                price: 100_000, usage: "/beli kelas mage" },
  { id: "buff_hp",         name: "❤️ Pulihkan HP",         description: "Restore HP ke maksimum seketika",                      price: 300,     usage: "/beli buff_hp" },
  // === WORK BUFFS ===
  { id: "buff_kerja",      name: "💼 Buff Kerja (2.5x)",   description: "Upah /kerja berikutnya 2.5x lipat (1x pakai)",         price: 500,     usage: "/beli buff_kerja" },
  { id: "mega_buff_kerja", name: "🚀 Mega Buff Kerja (5x)","description": "Upah /kerja berikutnya 5x lipat! (1x pakai)",        price: 3_000,   usage: "/beli mega_buff_kerja" },
  // === CRIME BUFFS ===
  { id: "buff_rampok",     name: "🗡️ Buff Kabur (1x)",    description: "Tidak masuk penjara jika /rampok atau /heist gagal",    price: 500,     usage: "/beli buff_rampok" },
  { id: "insurance",       name: "🛡️ Asuransi (1x)",      description: "Gagal rampok: tidak rugi cash DAN tidak masuk penjara", price: 1_500,   usage: "/beli insurance" },
  { id: "buff_heist",      name: "🏴‍☠️ Buff Heist (+40%)", description: "+40% peluang sukses /heist berikutnya (1x pakai)",      price: 800,     usage: "/beli buff_heist" },
  { id: "heist_master",    name: "👑 Heist Master (+70%)", description: "+70% peluang sukses /heist berikutnya! (1x pakai)",     price: 3_500,   usage: "/beli heist_master" },
  // === DEFENSE ===
  { id: "shield_pro",      name: "🔰 Pelindung Pro (1x)", description: "Anti dirampok 1x — perampok akan gagal otomatis",       price: 2_500,   usage: "/beli shield_pro" },
  // === GAMBLE BUFFS ===
  { id: "buff_gamble",     name: "🎰 Buff Judi 2x (1x)",  description: "Kemenangan judi berikutnya 2x lipat",                   price: 600,     usage: "/beli buff_gamble" },
  { id: "casino_vip",      name: "💎 Casino VIP 3x (1x)", description: "Kemenangan judi berikutnya 3x lipat! (1x pakai)",       price: 2_000,   usage: "/beli casino_vip" },
];

// Scale price for very rich players (anti-overpower)
function getScaledPrice(basePrice: number, totalWealth: number): { price: number; scaled: boolean } {
  if (totalWealth >= 500_000) return { price: basePrice * 2, scaled: true };
  return { price: basePrice, scaled: false };
}

export async function handleStore(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, `❌ Kamu belum punya karakter!\n\nGunakan /daftar untuk membuat karakter.`);
    return;
  }

  const totalWealth = player.cash + player.bankBalance;
  const { scaled } = getScaledPrice(1, totalWealth);

  let text = `🏪 *TOKO KERAJAAN*\n\n💰 Cash: *${player.cash.toLocaleString()} Emas*\n💎 Total Aset: *${totalWealth.toLocaleString()} Emas*\n`;
  if (scaled) text += `\n⚠️ *Harga 2x karena total aset >500k Emas!*\n`;
  text += `\nGunakan \`/beli [id] [arg]\` untuk membeli.\n\n`;

  const categories: [string, string][] = [
    ["UTILITY", "rename,kelas,buff_hp"],
    ["BUFF KERJA", "buff_kerja,mega_buff_kerja"],
    ["BUFF KEJAHATAN", "buff_rampok,insurance,buff_heist,heist_master"],
    ["PERTAHANAN", "shield_pro"],
    ["BUFF JUDI", "buff_gamble,casino_vip"],
  ];

  for (const [catName, ids] of categories) {
    text += `*── ${catName} ──*\n`;
    for (const id of ids.split(",")) {
      const item = STORE_ITEMS.find(i => i.id === id);
      if (!item) continue;
      const { price: scaledPrice } = getScaledPrice(item.price, totalWealth);
      const canAfford = player.cash >= scaledPrice;
      text += `${canAfford ? "✅" : "❌"} *${item.id}* — ${item.name}\n`;
      text += `   💰 ${scaledPrice.toLocaleString()} Emas${scaled && scaledPrice !== item.price ? ` _(base ${item.price.toLocaleString()})_` : ""} | ${item.description}\n`;
      text += `   📌 \`${item.usage}\`\n\n`;
    }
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

  const totalWealth = player.cash + player.bankBalance;
  const { price: effectivePrice } = getScaledPrice(item.price, totalWealth);

  if (player.cash < effectivePrice) {
    const kurang = effectivePrice - player.cash;
    await bot.sendMessage(chatId, `❌ *Cash tidak cukup!*\n\n💰 Harga: *${effectivePrice.toLocaleString()} Emas*\n💼 Cash kamu: *${player.cash.toLocaleString()} Emas*\n📉 Kurang: *${kurang.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }

  // === RENAME ===
  if (itemId === "rename") {
    const newName = args.slice(1).join(" ").trim();
    if (!newName || newName.length < 2 || newName.length > 20) {
      await bot.sendMessage(chatId, `❌ Nama tidak valid! Harus 2-20 karakter.\n\nContoh: \`/beli rename NamaBaru\``, { parse_mode: "Markdown" });
      return;
    }
    if (!/^[a-zA-Z0-9_ ]+$/.test(newName)) {
      await bot.sendMessage(chatId, `❌ Nama hanya boleh huruf, angka, spasi, dan underscore!`);
      return;
    }
    const oldName = player.characterName;
    await updatePlayer(telegramId, { cash: player.cash - effectivePrice, characterName: newName });
    await addTransaction(player.id, "store_rename", -effectivePrice, `Ganti nama: ${oldName} → ${newName}`);
    logger.info({ telegramId, oldName, newName }, "[STORE] Player renamed character");
    await bot.sendMessage(chatId, `✅ *NAMA BERHASIL DIGANTI!*\n\n🏷️ Nama baru: *${newName}*\n💰 Dibayar: *${effectivePrice.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }

  // === GANTI KELAS ===
  if (itemId === "kelas") {
    const newClass = args[1]?.toLowerCase().trim();
    const validClasses = Object.keys(CLASSES);
    if (!newClass || !validClasses.includes(newClass)) {
      await bot.sendMessage(chatId, `❌ Kelas tidak valid!\n\nKelas tersedia: *${validClasses.join(", ")}*\n\nContoh: \`/beli kelas mage\``, { parse_mode: "Markdown" });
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
    await updatePlayer(telegramId, { cash: player.cash - effectivePrice, characterClass: newClass, hp: newHp, maxHp: newHp, attack: newAtk, defense: newDef, activeBuffType: null });
    await addTransaction(player.id, "store_class_change", -effectivePrice, `Ganti kelas: ${oldClass} → ${newClass}`);
    logger.info({ telegramId, oldClass, newClass }, "[STORE] Player changed class");
    await bot.sendMessage(chatId, `✅ *KELAS BERHASIL DIGANTI!*\n\n${classData.emoji} Kelas baru: *${classData.name}*\n💰 Dibayar: *${effectivePrice.toLocaleString()} Emas*\n\n❤️ HP: *${newHp}/${newHp}*\n⚔️ ATK: *${newAtk}*\n🛡️ DEF: *${newDef}*\n\n_Stat disesuaikan Level ${player.level}._`, { parse_mode: "Markdown" });
    return;
  }

  // === BUFF HP ===
  if (itemId === "buff_hp") {
    if (player.hp >= player.maxHp) {
      await bot.sendMessage(chatId, `⚠️ HP kamu sudah penuh! *(${player.hp}/${player.maxHp})*`, { parse_mode: "Markdown" });
      return;
    }
    const restored = player.maxHp - player.hp;
    await updatePlayer(telegramId, { cash: player.cash - effectivePrice, hp: player.maxHp });
    await addTransaction(player.id, "store_buff", -effectivePrice, "Pulihkan HP");
    await bot.sendMessage(chatId, `✅ *HP DIPULIHKAN!*\n\n❤️ HP: *${player.maxHp}/${player.maxHp}* *(+${restored})*\n💰 Dibayar: *${effectivePrice.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }

  // === BUFF helpers (single activeBuffType slot) ===
  const buffItems: Record<string, { buffKey: string; msg: string }> = {
    buff_kerja:      { buffKey: "mage_buff",          msg: `💼 /kerja berikutnya menghasilkan *2.5x lipat* upah normal!` },
    mega_buff_kerja: { buffKey: "mega_buff",           msg: `🚀 /kerja berikutnya menghasilkan *5x lipat* upah! Luar biasa!` },
    buff_rampok:     { buffKey: "rogue_buff",          msg: `🗡️ Jika /rampok atau /heist berikutnya gagal, kamu *tidak masuk penjara!*` },
    insurance:       { buffKey: "insurance",           msg: `🛡️ Jika /rampok berikutnya gagal, kamu *tidak rugi cash dan tidak masuk penjara!*` },
    buff_heist:      { buffKey: "heist_buff",          msg: `🏴‍☠️ /heist berikutnya mendapat *+40% peluang sukses!*` },
    heist_master:    { buffKey: "heist_master_buff",   msg: `👑 /heist berikutnya mendapat *+70% peluang sukses!* Hampir pasti berhasil!` },
    shield_pro:      { buffKey: "shield_pro",          msg: `🔰 Kamu dilindungi dari 1x perampokan! Perampok berikutnya akan *otomatis gagal!*` },
    buff_gamble:     { buffKey: "cleric_buff",         msg: `🎰 Kemenangan judi berikutnya *2x lipat!*` },
    casino_vip:      { buffKey: "casino_vip_buff",     msg: `💎 Kemenangan judi berikutnya *3x lipat!* Mode VIP aktif!` },
  };

  const buffDef = buffItems[itemId];
  if (buffDef) {
    if (player.activeBuffType) {
      await bot.sendMessage(chatId, `⚠️ Kamu sudah punya buff aktif: *${player.activeBuffType}*\n\nGunakan atau tunggu buff selesai sebelum beli baru.`, { parse_mode: "Markdown" });
      return;
    }
    await updatePlayer(telegramId, { cash: player.cash - effectivePrice, activeBuffType: buffDef.buffKey });
    await addTransaction(player.id, "store_buff", -effectivePrice, `Beli ${item.name}`);
    logger.info({ telegramId, itemId, buffKey: buffDef.buffKey }, "[STORE] Buff purchased");
    await bot.sendMessage(chatId, `✅ *${item.name.toUpperCase()} AKTIF!*\n\n${buffDef.msg}\n\n💰 Dibayar: *${effectivePrice.toLocaleString()} Emas*`, { parse_mode: "Markdown" });
    return;
  }
}
