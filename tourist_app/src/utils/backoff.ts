import { APP_CONFIG } from '../constants/config';

export function computeNextRetryDelayMs(
  attemptCount: number,
  schedule: number[] = APP_CONFIG.backoffScheduleMs,
  jitterRatio = 0.15
): number {
  const index = Math.min(Math.max(attemptCount, 0), schedule.length - 1);
  const baseMs = schedule[index] ?? 120_000;
  const jitter = baseMs * jitterRatio * (Math.random() * 2 - 1);
  return Math.max(1_000, Math.round(baseMs + jitter));
}

export function computeNextRetryTimestamp(
  attemptCount: number,
  nowMs: number = Date.now(),
  schedule: number[] = APP_CONFIG.backoffScheduleMs
): number {
  const index = Math.min(Math.max(attemptCount, 0), schedule.length - 1);
  const baseMs = schedule[index] ?? 120_000;
  return nowMs + baseMs;
}
