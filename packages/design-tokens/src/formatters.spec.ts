import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatRelativeDateTime,
  formatTimerClock,
  getHeatmapLevel,
  getTimeOfDayGreeting,
} from './formatters.js';

describe('design-tokens formatters', () => {
  it('formats durations cleanly across minutes and hours', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(40 * 60)).toBe('40m');
    expect(formatDuration(90 * 60)).toBe('1h 30m');
    expect(formatDuration(245 * 3600 + 30 * 60)).toBe('245h 30m');
    expect(formatDuration(2 * 3600)).toBe('2h');
  });

  it('formats timer clock MM:SS and H:MM:SS', () => {
    expect(formatTimerClock(1500)).toBe('25:00');
    expect(formatTimerClock(65)).toBe('01:05');
    expect(formatTimerClock(3665)).toBe('1:01:05');
  });

  it('computes 5 heatmap intensity levels', () => {
    expect(getHeatmapLevel(0)).toBe(0);
    expect(getHeatmapLevel(15 * 60)).toBe(1);
    expect(getHeatmapLevel(60 * 60)).toBe(2);
    expect(getHeatmapLevel(120 * 60)).toBe(3);
    expect(getHeatmapLevel(240 * 60)).toBe(4);
  });

  it('formats relative dates and time-of-day greetings', () => {
    const now = new Date('2026-12-18T14:00:00');
    expect(formatRelativeDateTime('2026-12-18T10:24:00', now)).toMatch(/^Today, /);
    expect(formatRelativeDateTime('2026-12-17T21:07:00', now)).toMatch(/^Yesterday, /);
    expect(getTimeOfDayGreeting(new Date('2026-12-18T09:00:00'))).toBe('Good morning');
    expect(getTimeOfDayGreeting(new Date('2026-12-18T14:00:00'))).toBe('Good afternoon');
    expect(getTimeOfDayGreeting(new Date('2026-12-18T20:00:00'))).toBe('Good evening');
  });
});
