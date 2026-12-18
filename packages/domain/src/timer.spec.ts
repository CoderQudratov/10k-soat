import { describe, expect, it } from 'vitest';
import {
  computeSessionDurations,
  hasOverlappingSession,
  splitFocusedIntervalsByLocalDate,
} from './timer.js';

describe('timer domain engine', () => {
  it('computes focused seconds excluding pauses and breaks', () => {
    const t0 = new Date('2026-12-18T10:00:00.000Z');
    const t1 = new Date('2026-12-18T10:25:00.000Z'); // 1500s focused
    const t2 = new Date('2026-12-18T10:30:00.000Z'); // 300s break
    const t3 = new Date('2026-12-18T10:45:00.000Z'); // 900s focused
    const t4 = new Date('2026-12-18T10:50:00.000Z'); // 300s pause
    const t5 = new Date('2026-12-18T11:00:00.000Z'); // 600s focused

    const res = computeSessionDurations([
      { eventType: 'STARTED', occurredAt: t0 },
      { eventType: 'BREAK_STARTED', occurredAt: t1 },
      { eventType: 'BREAK_ENDED', occurredAt: t2 },
      { eventType: 'PAUSED', occurredAt: t3 },
      { eventType: 'RESUMED', occurredAt: t4 },
      { eventType: 'COMPLETED', occurredAt: t5 },
    ]);

    expect(res.focusedSeconds).toBe(3000);
    expect(res.breakSeconds).toBe(300);
    expect(res.pausedSeconds).toBe(300);
    expect(res.interruptionCount).toBe(1);
    expect(res.phase).toBe('ENDED');
    expect(res.focusedIntervals).toHaveLength(3);
  });

  it('computes live elapsed time when session is still active', () => {
    const t0 = new Date('2026-12-18T10:00:00.000Z');
    const now = new Date('2026-12-18T10:12:30.000Z');

    const res = computeSessionDurations([{ eventType: 'STARTED', occurredAt: t0 }], now);
    expect(res.focusedSeconds).toBe(750);
    expect(res.phase).toBe('FOCUSED');
  });

  it('handles DEVICE_SWITCHED events without altering timer phase or adding fake time', () => {
    const t0 = new Date('2026-12-18T10:00:00.000Z');
    const t1 = new Date('2026-12-18T10:05:00.000Z');
    const t2 = new Date('2026-12-18T10:10:00.000Z');
    const t3 = new Date('2026-12-18T10:20:00.000Z');

    const res = computeSessionDurations([
      { eventType: 'STARTED', occurredAt: t0 },
      { eventType: 'PAUSED', occurredAt: t1 },
      { eventType: 'DEVICE_SWITCHED', occurredAt: t2 },
      { eventType: 'RESUMED', occurredAt: t2 },
      { eventType: 'COMPLETED', occurredAt: t3 },
    ]);

    expect(res.focusedSeconds).toBe(900);
    expect(res.pausedSeconds).toBe(300);
  });

  it('splits focused intervals across local midnight in non-UTC timezones', () => {
    // Asia/Tashkent is UTC+5.
    // 2026-12-18T23:40:00+05:00 == 2026-12-18T18:40:00Z
    // 2026-12-19T00:30:00+05:00 == 2026-12-18T19:30:00Z
    const start = new Date('2026-12-18T18:40:00.000Z');
    const end = new Date('2026-12-18T19:30:00.000Z');

    const split = splitFocusedIntervalsByLocalDate([{ start, end }], 'Asia/Tashkent', 3000);
    expect(split.get('2026-12-18')).toBe(1200);
    expect(split.get('2026-12-19')).toBe(1800);
  });

  it('detects overlapping intervals while permitting touching endpoints', () => {
    const existing = [
      {
        start: new Date('2026-12-18T10:00:00.000Z'),
        end: new Date('2026-12-18T11:00:00.000Z'),
      },
    ];

    expect(
      hasOverlappingSession(
        {
          start: new Date('2026-12-18T10:30:00.000Z'),
          end: new Date('2026-12-18T11:30:00.000Z'),
        },
        existing,
      ),
    ).toBe(true);

    expect(
      hasOverlappingSession(
        {
          start: new Date('2026-12-18T11:00:00.000Z'),
          end: new Date('2026-12-18T12:00:00.000Z'),
        },
        existing,
      ),
    ).toBe(false);
  });
});
