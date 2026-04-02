import TelegramBot from "node-telegram-bot-api";
import { getPlayer, updatePlayer } from "../db.js";
import { formatCooldown } from "../constants.js";

const SKILL_COOLDOWNS: Record<string, number> = {
  warrior: 3 * 60 * 60 * 1000,  // 3 jam
  mage:    5 * 60 * 60 * 1000,  // 5 jam
  rogue:   6 * 60 * 60 * 1000,  // 6 jam
  cleric:  4 * 60 * 60 * 1000,  // 4 jam
};

const SKILLS: Record<string, { name: string; emoji: string; description: string; passive: string }> = {
  warrior: {
    name: "Serangan Brutal",
    emoji: "🗡️",
    description: "Duel berikutnya: ATK +80%, kemenangan dijamin jika selisih ATK kecil.",
    passive: "⚔️ Passive: DEF +30% di semua duel, target SULIT merampokmu (min loot dari kamu -30%)",
  },
  mage: {
    name: "Mantra Emas",
    emoji: "✨",
    description: "Kerja berikutnya mendapat upah 2.5x lipat!",
    passive: "🔮 Passive: 25% chance critical kerja (+50% bonus), tapi DEF sangat rendah di duel",
  },
  rogue: {
    name: "Kabur",
    emoji: "💨",
    description: "Langsung bebas dari penjara ATAU rampok berikutnya bebas penjara jika gagal.",
    passive: "🗡️ Passive: +15% sukses rampok, +10% sukses heist, loot +20% saat berhasil",
  },
  cleric: {
    name: "Berkah Dewata",
    emoji: "🙏",
    description: "Judi berikutnya: kemenangan 2x lipat!",
    passive: "✨ Passive: HP recover 30% sebelum duel, bonus DEF +15% dari blessing",
  },
};

export async function handleSkillInfo(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, "❌ Kamu belum punya karakter! Gunakan /daftar dulu.");
    return;
  }

  const skill = SKILLS[player.characterClass];
  if (!skill) return;

  const cooldownMs = SKILL_COOLDOWNS[player.characterClass] ?? 0;
  const now = Date.now();
  const lastUsed = player.lastSkillUsed ? player.lastSkillUsed.getTime() : 0;
  const elapsed = now - lastUsed;
  const onCooldown = elapsed < cooldownMs;
  const remaining = cooldownMs - elapsed;

  const buffActive = player.activeBuffType === `${player.characterClass}_buff`;
  const cooldownText = onCooldown
    ? `⏳ Cooldown: *${formatCooldown(remaining)}* lagi`
    : `✅ *Skill siap digunakan!*`;

  const text = `
🌟 *SKILL INFO — ${player.characterName}*

${skill.emoji} *${skill.name}*
📝 ${skill.description}

${skill.passive}

━━━━━━━━━━━━━━━
Status: ${cooldownText}
${buffActive ? "⚡ *Buff AKTIF* — siap dikonsumsi!" : ""}
${onCooldown ? "" : "Gunakan /skill untuk mengaktifkan!"}
  `;

  await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
}

export async function handleUseSkill(bot: TelegramBot, msg: TelegramBot.Message) {
  const chatId = msg.chat.id;
  const telegramId = msg.from?.id;
  if (!telegramId) return;

  const player = await getPlayer(telegramId);
  if (!player) {
    await bot.sendMessage(chatId, "❌ Kamu belum punya karakter! Gunakan /daftar dulu.");
    return;
  }

  const skill = SKILLS[player.characterClass];
  if (!skill) return;

  const cooldownMs = SKILL_COOLDOWNS[player.characterClass] ?? 0;
  const now = Date.now();
  const lastUsed = player.lastSkillUsed ? player.lastSkillUsed.getTime() : 0;
  const elapsed = now - lastUsed;

  if (elapsed < cooldownMs) {
    const remaining = cooldownMs - elapsed;
    await bot.sendMessage(
      chatId,
      `⏳ *${skill.name}* masih dalam cooldown!\n\nTunggu *${formatCooldown(remaining)}* lagi.`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  const buffKey = `${player.characterClass}_buff`;

  if (player.characterClass === "rogue" && player.isInJail) {
    const jailTimeLeft = player.jailUntil ? player.jailUntil.getTime() - Date.now() : 0;
    if (jailTimeLeft > 0) {
      await updatePlayer(telegramId, {
        isInJail: false,
        jailUntil: null,
        lastSkillUsed: new Date(),
      });
      await bot.sendMessage(
        chatId,
        `💨 *KABUR BERHASIL!*\n\n${player.characterName} berhasil melarikan diri dari penjara!\n\nKamu bebas sekarang! 🏃‍♂️`,
        { parse_mode: "Markdown" }
      );
      return;
    }
  }

  await updatePlayer(telegramId, {
    lastSkillUsed: new Date(),
    activeBuffType: buffKey,
  });

  const effectText: Record<string, string> = {
    warrior: "⚔️ Duel berikutmu akan sangat mematikan!\nATK +80% dan peluang menang meningkat drastis!",
    mage:    "✨ Mantra emas siap!\nKerja berikutmu akan menghasilkan 2.5x upah normal!",
    rogue:   "🗡️ Mode kabur aktif!\nJika rampok berikutmu gagal, kamu tidak akan masuk penjara!",
    cleric:  "🙏 Berkah Dewata turun!\nKemenangan judi berikutmu akan 2x lipat!",
  };

  await bot.sendMessage(
    chatId,
    `${skill.emoji} *SKILL AKTIF: ${skill.name.toUpperCase()}!*\n\n${effectText[player.characterClass] ?? "Buff aktif!"}\n\n⏰ Cooldown: ${formatCooldown(cooldownMs)}`,
    { parse_mode: "Markdown" }
  );
}

export function hasActiveBuff(player: { activeBuffType: string | null; characterClass: string }): boolean {
  return player.activeBuffType === `${player.characterClass}_buff`;
}

export function getSkillCooldownMs(characterClass: string): number {
  return SKILL_COOLDOWNS[characterClass] ?? 0;
}
