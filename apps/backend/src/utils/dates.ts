import {
  getKolkataMonthRange,
  getKolkataParts,
  getKolkataQuarterRange,
  getKolkataYearRange,
  parseKolkataEndDate,
  parseKolkataStartDate,
} from '@spendwise/shared';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface MonthYear {
  month: number;
  year: number;
}

export interface MonthSlot extends MonthYear {
  monthKey: string;
  label: string;
}

export function resolveMonthYear(
  month?: number,
  year?: number,
  now: Date = new Date(),
): MonthYear {
  const parts = getKolkataParts(now);
  return {
    month: month ?? parts.month,
    year: year ?? parts.year,
  };
}

export function resolveQuarterYear(
  quarter?: number,
  year?: number,
  now: Date = new Date(),
): { quarter: 1 | 2 | 3 | 4; year: number } {
  const parts = getKolkataParts(now);
  return {
    quarter: (quarter ?? parts.quarter) as 1 | 2 | 3 | 4,
    year: year ?? parts.year,
  };
}

export function getMonthUtcRange(year: number, month: number): {
  start: Date;
  endExclusive: Date;
  daysInMonth: number;
} {
  const range = getKolkataMonthRange(year, month);
  return {
    start: range.startUtc,
    endExclusive: range.endExclusiveUtc,
    daysInMonth: range.daysInMonth,
  };
}

export function getQuarterUtcRange(year: number, quarter: 1 | 2 | 3 | 4): {
  start: Date;
  endExclusive: Date;
  months: [number, number, number];
} {
  const range = getKolkataQuarterRange(year, quarter);
  return {
    start: range.startUtc,
    endExclusive: range.endExclusiveUtc,
    months: range.months,
  };
}

export function getYearUtcRange(year: number): {
  start: Date;
  endExclusive: Date;
} {
  const range = getKolkataYearRange(year);
  return {
    start: range.startUtc,
    endExclusive: range.endExclusiveUtc,
  };
}

export function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function formatMonthLabel(year: number, month: number): string {
  const shortMonth = SHORT_MONTHS[month - 1] ?? 'Jan';
  return `${shortMonth} ${year}`;
}

export function formatShortMonth(month: number): string {
  return SHORT_MONTHS[month - 1] ?? 'Jan';
}

export function getTrailingMonths(year: number, month: number, count: number): MonthSlot[] {
  const slots: MonthSlot[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - 1 - offset, 1));
    const slotYear = date.getUTCFullYear();
    const slotMonth = date.getUTCMonth() + 1;
    slots.push({
      year: slotYear,
      month: slotMonth,
      monthKey: formatMonthKey(slotYear, slotMonth),
      label: SHORT_MONTHS[slotMonth - 1] ?? 'Jan',
    });
  }
  return slots;
}

export function parseStartDateBoundary(value: string): Date {
  return parseKolkataStartDate(value);
}

export function parseEndDateBoundary(value: string): Date {
  return parseKolkataEndDate(value);
}
