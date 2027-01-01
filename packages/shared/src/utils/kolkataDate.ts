import type { BudgetPeriodType, RecurringFrequency } from '../types/finance.js';

/**
 * India Standard Time (Asia/Kolkata) is fixed at UTC+05:30 with no DST.
 */
export const KOLKATA_OFFSET_MINUTES = 330;
export const KOLKATA_OFFSET_MS = KOLKATA_OFFSET_MINUTES * 60 * 1000;

export interface KolkataDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  quarter: 1 | 2 | 3 | 4;
  isoDate: string;
  monthKey: string;
}

export function getKolkataParts(date: Date = new Date()): KolkataDateParts {
  const shifted = new Date(date.getTime() + KOLKATA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const quarter = (Math.floor((month - 1) / 3) + 1) as 1 | 2 | 3 | 4;
  const monthStr = String(month).padStart(2, '0');
  const dayStr = String(day).padStart(2, '0');

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    quarter,
    isoDate: `${year}-${monthStr}-${dayStr}`,
    monthKey: `${year}-${monthStr}`,
  };
}

export function kolkataLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  const utcMs =
    Date.UTC(year, month - 1, day, hour, minute, second, ms) - KOLKATA_OFFSET_MS;
  return new Date(utcMs);
}

export function getKolkataMonthRange(
  year: number,
  month: number,
): { startUtc: Date; endExclusiveUtc: Date; daysInMonth: number } {
  const startUtc = kolkataLocalToUtc(year, month, 1, 0, 0, 0, 0);
  const nextMonthDate = new Date(Date.UTC(year, month, 1));
  const nextYear = nextMonthDate.getUTCFullYear();
  const nextMonth = nextMonthDate.getUTCMonth() + 1;
  const endExclusiveUtc = kolkataLocalToUtc(nextYear, nextMonth, 1, 0, 0, 0, 0);
  const daysInMonth = Math.round(
    (endExclusiveUtc.getTime() - startUtc.getTime()) / (24 * 60 * 60 * 1000),
  );
  return { startUtc, endExclusiveUtc, daysInMonth };
}

export function getKolkataQuarterRange(
  year: number,
  quarter: 1 | 2 | 3 | 4,
): { startUtc: Date; endExclusiveUtc: Date; months: [number, number, number] } {
  const startMonth = (quarter - 1) * 3 + 1;
  const startUtc = kolkataLocalToUtc(year, startMonth, 1, 0, 0, 0, 0);
  const endMonthDate = new Date(Date.UTC(year, startMonth + 2, 1));
  const endExclusiveUtc = kolkataLocalToUtc(
    endMonthDate.getUTCFullYear(),
    endMonthDate.getUTCMonth() + 1,
    1,
    0,
    0,
    0,
    0,
  );
  return {
    startUtc,
    endExclusiveUtc,
    months: [startMonth, startMonth + 1, startMonth + 2],
  };
}

export function getKolkataYearRange(year: number): {
  startUtc: Date;
  endExclusiveUtc: Date;
} {
  return {
    startUtc: kolkataLocalToUtc(year, 1, 1, 0, 0, 0, 0),
    endExclusiveUtc: kolkataLocalToUtc(year + 1, 1, 1, 0, 0, 0, 0),
  };
}

export function parseKolkataStartDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match) {
    return kolkataLocalToUtc(Number(match[1]), Number(match[2]), Number(match[3]), 0, 0, 0, 0);
  }
  return new Date(value);
}

export function parseKolkataEndDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match) {
    return kolkataLocalToUtc(
      Number(match[1]),
      Number(match[2]),
      Number(match[3]),
      23,
      59,
      59,
      999,
    );
  }
  return new Date(value);
}

export function buildPeriodKey(
  periodType: BudgetPeriodType,
  year: number,
  monthOrQuarter: number,
): string {
  if (periodType === 'YEARLY') {
    return String(year);
  }
  if (periodType === 'QUARTERLY') {
    return `${year}-Q${monthOrQuarter}`;
  }
  return `${year}-${String(monthOrQuarter).padStart(2, '0')}`;
}

export function getDaysInUtcMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Computes the next recurring due date in Asia/Kolkata preserving time-of-day
 * and clamping month-ends (e.g., Jan 31 -> Feb 28/29).
 */
export function computeNextRecurringDate(
  current: Date,
  frequency: RecurringFrequency,
): Date {
  const parts = getKolkataParts(current);

  if (frequency === 'DAILY') {
    return new Date(current.getTime() + 24 * 60 * 60 * 1000);
  }
  if (frequency === 'WEEKLY') {
    return new Date(current.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  if (frequency === 'MONTHLY') {
    const nextMonthZeroBased = parts.month; // current 1-based month is next 0-based month
    const temp = new Date(Date.UTC(parts.year, nextMonthZeroBased, 1));
    const targetYear = temp.getUTCFullYear();
    const targetMonth = temp.getUTCMonth() + 1;
    const clampedDay = Math.min(parts.day, getDaysInUtcMonth(targetYear, targetMonth));
    return kolkataLocalToUtc(
      targetYear,
      targetMonth,
      clampedDay,
      parts.hour,
      parts.minute,
      parts.second,
      0,
    );
  }
  const targetYear = parts.year + 1;
  const clampedDay = Math.min(parts.day, getDaysInUtcMonth(targetYear, parts.month));
  return kolkataLocalToUtc(
    targetYear,
    parts.month,
    clampedDay,
    parts.hour,
    parts.minute,
    parts.second,
    0,
  );
}
