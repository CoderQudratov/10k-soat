const dateFormatCache = new Map<string, Intl.DateTimeFormat>();
const dateTimeFormatCache = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = dateFormatCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dateFormatCache.set(timezone, fmt);
  }
  return fmt;
}

function getDateTimePartsFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = dateTimeFormatCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    dateTimeFormatCache.set(timezone, fmt);
  }
  return fmt;
}

/**
 * Formats a UTC instant into the user's local calendar date (`YYYY-MM-DD`).
 */
export function formatLocalDate(instant: Date, timezone = 'UTC'): string {
  const parts = getDateFormatter(timezone).formatToParts(instant);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Returns local year, month, day, hour, minute, second for an instant in an IANA timezone.
 */
export function getLocalDateTimeParts(instant: Date, timezone = 'UTC') {
  const parts = getDateTimePartsFormatter(timezone).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
  };
}

/**
 * Parses a `YYYY-MM-DD` calendar date into a UTC midnight Date object for date arithmetic.
 */
export function parseCalendarDateUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!, 0, 0, 0, 0));
}

/**
 * Adds signed calendar days to a `YYYY-MM-DD` string.
 */
export function addCalendarDays(dateStr: string, deltaDays: number): string {
  const dt = parseCalendarDateUtc(dateStr);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Difference in calendar days (`a - b`) between two `YYYY-MM-DD` strings.
 */
export function diffCalendarDays(aDateStr: string, bDateStr: string): number {
  const a = parseCalendarDateUtc(aDateStr).getTime();
  const b = parseCalendarDateUtc(bDateStr).getTime();
  return Math.round((a - b) / 86_400_000);
}

/**
 * Finds the UTC timestamp of the next local midnight strictly after `instant` in `timezone`.
 * Uses binary search over a 30-hour window so DST transitions (23h/25h days) are exact to the second.
 */
export function findNextLocalMidnight(instant: Date, timezone = 'UTC'): Date {
  const currentLocalDate = formatLocalDate(instant, timezone);
  let low = Math.floor(instant.getTime() / 1000) + 1;
  let high = low + 30 * 3600;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const midDate = formatLocalDate(new Date(mid * 1000), timezone);
    if (midDate === currentLocalDate) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  return new Date(low * 1000);
}

/**
 * Computes the local week start date (`YYYY-MM-DD`) given `weekStartsOn` (0=Sunday .. 6=Saturday).
 */
export function getLocalWeekStartDate(todayLocalDate: string, weekStartsOn = 1): string {
  const utcDate = parseCalendarDateUtc(todayLocalDate);
  const dow = utcDate.getUTCDay();
  const offset = (dow - weekStartsOn + 7) % 7;
  return addCalendarDays(todayLocalDate, -offset);
}

export function getLocalMonthStartDate(todayLocalDate: string): string {
  return `${todayLocalDate.slice(0, 7)}-01`;
}
