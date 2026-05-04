import { logger } from "../lib/logger.js";

export type StatusType = "blessed" | "cursed" | "lucky" | "wounded" | "king" | "revenged";

export type PlayerStatusEntry = {
  type: StatusType;
  expiresAt: number;
  emoji: string;
  label: string;
};

const STATUS_META: Record<StatusType, { emoji: string; label: string }> = {
  blessed:  { emoji: "✨", label: "Diberkahi" },
  cursed:   { emoji: "💀", label: "Terkutuk" },
  lucky:    { emoji: "🍀", label: "Hoki" },
  wounded:  { emoji: "🩹", label: "Terluka" },
  king:     { emoji: "👑", label: "Raja Sehari" },
  revenged: { emoji: "🔥", label: "Balas Dendam" },
};

const _store = new Map<number, PlayerStatusEntry[]>();

function _clean(telegramId: number): void {
  const now = Date.now();
  const entries = _store.get(telegramId) ?? [];
  const valid = entries.filter(e => e.expiresAt > now);
  if (valid.length === 0) _store.delete(telegramId);
  else _store.set(telegramId, valid);
}

export function getStatuses(telegramId: number): PlayerStatusEntry[] {
  _clean(telegramId);
  return _store.get(telegramId) ?? [];
}

export function hasStatus(telegramId: number, type: StatusType): boolean {
  return getStatuses(telegramId).some(e => e.type === type);
}

export function addStatus(telegramId: number, type: StatusType, durationMs: number): void {
  _clean(telegramId);
  const entries = _store.get(telegramId) ?? [];
  const filtered = entries.filter(e => e.type !== type);
  filtered.push({ type, expiresAt: Date.now() + durationMs, ...STATUS_META[type] });
  _store.set(telegramId, filtered);
  logger.info({ telegramId, type, durationMs }, "[STATUS] Player status added");
}

export function removeStatus(telegramId: number, type: StatusType): void {
  _clean(telegramId);
  const entries = _store.get(telegramId) ?? [];
  _store.set(telegramId, entries.filter(e => e.type !== type));
}

export function clearAllStatuses(telegramId: number): void {
  _store.delete(telegramId);
}

export function purgeExpiredStatuses(): void {
  const now = Date.now();
  for (const [id, entries] of _store.entries()) {
    const valid = entries.filter(e => e.expiresAt > now);
    if (valid.length === 0) _store.delete(id);
    else _store.set(id, valid);
  }
}

export function applyStatusToReward(telegramId: number, baseAmount: number): { amount: number; modifiers: string[] } {
  const statuses = getStatuses(telegramId);
  let amount = baseAmount;
  const modifiers: string[] = [];
  for (const s of statuses) {
    switch (s.type) {
      case "blessed":  amount = Math.floor(amount * 1.10); modifiers.push("✨ Diberkahi: +10% reward"); break;
      case "cursed":   amount = Math.floor(amount * 0.90); modifiers.push("💀 Terkutuk: -10% reward"); break;
      case "lucky":    amount = Math.floor(amount * 1.15); modifiers.push("🍀 Hoki: +15% reward"); break;
      case "wounded":  amount = Math.floor(amount * 0.90); modifiers.push("🩹 Terluka: -10% reward"); break;
      case "king":     amount = Math.floor(amount * 1.30); modifiers.push("👑 Raja Sehari: +30% reward"); break;
      case "revenged": amount = Math.floor(amount * 1.20); modifiers.push("🔥 Balas Dendam: +20% reward"); break;
    }
  }
  return { amount, modifiers };
}

export function applyStatusToSuccess(telegramId: number, baseChance: number): number {
  const statuses = getStatuses(telegramId);
  let chance = baseChance;
  for (const s of statuses) {
    switch (s.type) {
      case "blessed":  chance += 0.05; break;
      case "cursed":   chance -= 0.10; break;
      case "lucky":    chance += 0.15; break;
      case "wounded":  chance -= 0.15; break;
      case "king":     chance += 0.10; break;
      case "revenged": chance += 0.10; break;
    }
  }
  return Math.max(0.05, Math.min(0.95, chance));
}

export function formatStatuses(telegramId: number): string {
  const statuses = getStatuses(telegramId);
  if (statuses.length === 0) return "";
  return statuses.map(s => {
    const mins = Math.max(0, Math.floor((s.expiresAt - Date.now()) / 60_000));
    return `${s.emoji} *${s.label}* (${mins}m)`;
  }).join(", ");
}
