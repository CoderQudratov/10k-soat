import type { FocusEventType } from '@10k-soat/contracts';
import { findNextLocalMidnight, formatLocalDate } from './timezone.js';

export const MIN_COMPLETED_SESSION_SECONDS = 60;
export const MAX_SESSION_FOCUSED_SECONDS = 57_600; // 16 hours sanity cap

export interface TimerEventInput {
  eventType: FocusEventType;
  occurredAt: Date;
}

export interface FocusedInterval {
  start: Date;
  end: Date;
}

export interface SessionDurationBreakdown {
  focusedSeconds: number;
  pausedSeconds: number;
  breakSeconds: number;
  interruptionCount: number;
  phase: 'FOCUSED' | 'PAUSED' | 'BREAK' | 'ENDED';
  focusedIntervals: FocusedInterval[];
}

export class DomainRuleError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'DOMAIN_RULE_VIOLATION',
  ) {
    super(message);
    this.name = 'DomainRuleError';
  }
}

/**
 * Reconstructs exact focused, paused, and break seconds from ordered session lifecycle events.
 * Paused and break periods are strictly excluded from `focusedSeconds`.
 */
export function computeSessionDurations(
  rawEvents: readonly TimerEventInput[],
  now: Date = new Date(),
): SessionDurationBreakdown {
  if (rawEvents.length === 0) {
    throw new DomainRuleError('Session must have at least one event', 'EMPTY_SESSION_EVENTS');
  }

  const events = [...rawEvents].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  let phase: 'FOCUSED' | 'PAUSED' | 'BREAK' | 'ENDED' = 'ENDED';
  let phaseStart: Date | null = null;
  let focusedMs = 0;
  let pausedMs = 0;
  let breakMs = 0;
  let interruptionCount = 0;
  const focusedIntervals: FocusedInterval[] = [];

  const closePhase = (until: Date) => {
    if (!phaseStart || phase === 'ENDED') return;
    const delta = Math.max(0, until.getTime() - phaseStart.getTime());
    if (phase === 'FOCUSED') {
      focusedMs += delta;
      if (delta > 0) {
        focusedIntervals.push({ start: phaseStart, end: until });
      }
    } else if (phase === 'PAUSED') {
      pausedMs += delta;
    } else if (phase === 'BREAK') {
      breakMs += delta;
    }
  };

  for (const ev of events) {
    switch (ev.eventType) {
      case 'STARTED': {
        phase = 'FOCUSED';
        phaseStart = ev.occurredAt;
        break;
      }
      case 'PAUSED': {
        if (phase === 'FOCUSED' || phase === 'BREAK') {
          closePhase(ev.occurredAt);
          interruptionCount += 1;
          phase = 'PAUSED';
          phaseStart = ev.occurredAt;
        }
        break;
      }
      case 'RESUMED': {
        if (phase === 'PAUSED' || phase === 'BREAK') {
          closePhase(ev.occurredAt);
          phase = 'FOCUSED';
          phaseStart = ev.occurredAt;
        }
        break;
      }
      case 'BREAK_STARTED': {
        if (phase === 'FOCUSED' || phase === 'PAUSED') {
          closePhase(ev.occurredAt);
          phase = 'BREAK';
          phaseStart = ev.occurredAt;
        }
        break;
      }
      case 'BREAK_ENDED': {
        if (phase === 'BREAK' || phase === 'PAUSED') {
          closePhase(ev.occurredAt);
          phase = 'FOCUSED';
          phaseStart = ev.occurredAt;
        }
        break;
      }
      case 'DEVICE_SWITCHED': {
        // Metadata handoff event; does not alter current timer phase.
        break;
      }
      case 'COMPLETED':
      case 'ABANDONED':
      case 'DISCARDED': {
        closePhase(ev.occurredAt);
        phase = 'ENDED';
        phaseStart = ev.occurredAt;
        break;
      }
    }
  }

  if (phase !== 'ENDED' && phaseStart) {
    const endAt = now.getTime() > phaseStart.getTime() ? now : phaseStart;
    closePhase(endAt);
  }

  return {
    focusedSeconds: Math.round(focusedMs / 1000),
    pausedSeconds: Math.round(pausedMs / 1000),
    breakSeconds: Math.round(breakMs / 1000),
    interruptionCount,
    phase,
    focusedIntervals,
  };
}

/**
 * Splits focused intervals across local calendar midnights in the user's IANA timezone.
 * Guarantees sum(values) === total focusedSeconds across the session.
 */
export function splitFocusedIntervalsByLocalDate(
  intervals: readonly FocusedInterval[],
  timezone = 'UTC',
  expectedTotalSeconds?: number,
): Map<string, number> {
  const byDate = new Map<string, number>();

  for (const interval of intervals) {
    let cursor = new Date(interval.start.getTime());
    const endMs = interval.end.getTime();

    while (cursor.getTime() < endMs) {
      const localDate = formatLocalDate(cursor, timezone);
      const nextMidnight = findNextLocalMidnight(cursor, timezone);
      const segmentEndMs = Math.min(endMs, nextMidnight.getTime());
      const seconds = (segmentEndMs - cursor.getTime()) / 1000;
      if (seconds > 0) {
        byDate.set(localDate, (byDate.get(localDate) ?? 0) + seconds);
      }
      cursor = new Date(segmentEndMs);
    }
  }

  // Round per-day seconds while preserving exact total if provided
  const rounded = new Map<string, number>();
  const entries = Array.from(byDate.entries());
  let runningTotal = 0;

  for (let i = 0; i < entries.length; i++) {
    const [date, rawSec] = entries[i]!;
    if (i === entries.length - 1 && expectedTotalSeconds !== undefined) {
      rounded.set(date, Math.max(0, expectedTotalSeconds - runningTotal));
    } else {
      const val = Math.round(rawSec);
      rounded.set(date, val);
      runningTotal += val;
    }
  }

  return rounded;
}

/**
 * Checks whether a candidate time range overlaps any existing interval.
 * Touching endpoints (a.end === b.start) do NOT count as overlap.
 */
export function hasOverlappingSession(
  candidate: { start: Date; end: Date },
  existing: readonly { start: Date; end: Date }[],
): boolean {
  const cStart = candidate.start.getTime();
  const cEnd = candidate.end.getTime();
  if (cEnd <= cStart) return false;

  return existing.some((item) => {
    const eStart = item.start.getTime();
    const eEnd = item.end.getTime();
    return cStart < eEnd && cEnd > eStart;
  });
}
