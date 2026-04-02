import { logger } from "../lib/logger.js";

let manualEventId: string | null = null;
let manualEventEndsAt: Date | null = null;
let lastKnownEventId: string | null = null;

export const BOT_START_TIME = Math.floor(Date.now() / 1000);

export function setManualEvent(eventId: string | null, durationSeconds?: number): void {
  manualEventId = eventId;
  if (eventId && durationSeconds) {
    manualEventEndsAt = new Date(Date.now() + durationSeconds * 1000);
  } else {
    manualEventEndsAt = null;
  }
  logger.info({ eventId, endsAt: manualEventEndsAt }, "[STATE] Manual event set by owner");
}

export function clearManualEvent(): void {
  logger.info({ previousEvent: manualEventId }, "[STATE] Manual event cleared by owner");
  manualEventId = null;
  manualEventEndsAt = null;
}

export function getManualEventId(): string | null {
  if (manualEventId && manualEventEndsAt && Date.now() > manualEventEndsAt.getTime()) {
    logger.info({ eventId: manualEventId }, "[STATE] Manual event expired, reverting to auto");
    manualEventId = null;
    manualEventEndsAt = null;
  }
  return manualEventId;
}

export function getManualEventEndsAt(): Date | null {
  return manualEventEndsAt;
}

export function getLastKnownEventId(): string | null {
  return lastKnownEventId;
}

export function setLastKnownEventId(id: string): void {
  lastKnownEventId = id;
}
