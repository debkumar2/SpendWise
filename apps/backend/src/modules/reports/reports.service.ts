import {
  fromPaise,
  getKolkataParts,
  subtractMoney,
  sumMoney,
  TIMEZONE_KOLKATA,
  toPaise,
  type CustomReportQuery,
  type CustomReportResponse,
  type DailySpendingPoint,
  type IncomeExpensePoint,
  type MonthlyReportResponse,
  type MonthlySpendingSummary,
  type PeriodComparisonDelta,
  type QuarterlyReportResponse,
  type YearlyReportResponse,
} from '@spendwise/shared';
import { decimalToNumber, type SpendWisePrismaClient } from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import {
  formatMonthKey,
  formatMonthLabel,
  formatShortMonth,
  getMonthUtcRange,
  getQuarterUtcRange,
  getYearUtcRange,
  parseEndDateBoundary,
  parseStartDateBoundary,
  resolveMonthYear,
  resolveQuarterYear,
} from '../../utils/dates.js';
import { buildCategoryBreakdown } from '../analytics/analytics.service.js';
import {
  toTransactionDto,
  TRANSACTION_INCLUDE,
  type TransactionRow,
} from '../transactions/transactions.service.js';

function percentChange(current: number, previous: number): number | null {
  const prevPaise = toPaise(previous);
  if (prevPaise === 0) {
    return null;
  }
  const currPaise = toPaise(current);
  return Number((((currPaise - prevPaise) / Math.abs(prevPaise)) * 100).toFixed(1));
}

function sumIncomeExpensePaise(rows: TransactionRow[]): {
  incomePaise: number;
  expensePaise: number;
} {
  let incomePaise = 0;
  let expensePaise = 0;
  for (const row of rows) {
    if (row.type === 'TRANSFER') {
      continue;
    }
    const paise = toPaise(decimalToNumber(row.amount));
    if (row.type === 'INCOME') {
      incomePaise += paise;
    } else if (row.type === 'EXPENSE') {
      expensePaise += paise;
    }
  }
  return { incomePaise, expensePaise };
}

function buildComparisonDelta(
  currentIncome: number,
  currentExpenses: number,
  currentSavings: number,
  previousRows: TransactionRow[],
): PeriodComparisonDelta {
  const prev = sumIncomeExpensePaise(previousRows);
  const previousIncome = fromPaise(prev.incomePaise);
  const previousExpenses = fromPaise(prev.expensePaise);
  const previousSavings = subtractMoney(previousIncome, previousExpenses);

  return {
    previousIncome,
    previousExpenses,
    previousSavings,
    incomeChangePercent: percentChange(currentIncome, previousIncome),
    expenseChangePercent: percentChange(currentExpenses, previousExpenses),
    savingsChangePercent: percentChange(currentSavings, previousSavings),
  };
}

function buildDailySeries(
  rows: TransactionRow[],
  fixedYear?: number,
  fixedMonth?: number,
  daysInMonth?: number,
): DailySpendingPoint[] {
  const dayMap = new Map<string, { incomePaise: number; expensePaise: number }>();

  if (fixedYear && fixedMonth && daysInMonth) {
    const monthStr = String(fixedMonth).padStart(2, '0');
    for (let day = 1; day <= daysInMonth; day += 1) {
      const isoDate = `${fixedYear}-${monthStr}-${String(day).padStart(2, '0')}`;
      dayMap.set(isoDate, { incomePaise: 0, expensePaise: 0 });
    }
  }

  for (const row of rows) {
    if (row.type === 'TRANSFER') {
      continue;
    }
    const ist = getKolkataParts(row.transactionDate);
    const bucket = dayMap.get(ist.isoDate) ?? { incomePaise: 0, expensePaise: 0 };
    const paise = toPaise(decimalToNumber(row.amount));
    if (row.type === 'INCOME') {
      bucket.incomePaise += paise;
    } else {
      bucket.expensePaise += paise;
    }
    dayMap.set(ist.isoDate, bucket);
  }

  return Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bucket]) => ({
      date,
      label: date.slice(8, 10),
      income: fromPaise(bucket.incomePaise),
      expense: fromPaise(bucket.expensePaise),
    }));
}

export class ReportsService {
  constructor(private readonly prisma: SpendWisePrismaClient) {}

  async getMonthlyReport(
    userId: string,
    month?: number,
    year?: number,
  ): Promise<MonthlyReportResponse> {
    const resolved = resolveMonthYear(month, year);
    const currentRange = getMonthUtcRange(resolved.year, resolved.month);
    const prevMonth = resolved.month === 1 ? 12 : resolved.month - 1;
    const prevYear = resolved.month === 1 ? resolved.year - 1 : resolved.year;
    const prevRange = getMonthUtcRange(prevYear, prevMonth);

    const [accounts, monthRows, prevMonthRows, afterRows] = await Promise.all([
      this.prisma.account.findMany({
        where: { userId },
        select: { balance: true },
      }),
      this.prisma.transaction.findMany({
        where: {
          userId,
          transactionDate: {
            gte: currentRange.start,
            lt: currentRange.endExclusive,
          },
        },
        include: TRANSACTION_INCLUDE,
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      }) as Promise<TransactionRow[]>,
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ['INCOME', 'EXPENSE'] },
          transactionDate: {
            gte: prevRange.start,
            lt: prevRange.endExclusive,
          },
        },
        include: TRANSACTION_INCLUDE,
      }) as Promise<TransactionRow[]>,
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ['INCOME', 'EXPENSE'] },
          transactionDate: { gte: currentRange.endExclusive },
        },
        select: { type: true, amount: true },
      }),
    ]);

    const currentLiquidity = sumMoney(
      accounts.map((account) => decimalToNumber(account.balance)),
    );

    let afterNetPaise = 0;
    for (const row of afterRows) {
      const paise = toPaise(decimalToNumber(row.amount));
      afterNetPaise += row.type === 'INCOME' ? paise : -paise;
    }

    const totalsPaise = sumIncomeExpensePaise(monthRows);
    const income = fromPaise(totalsPaise.incomePaise);
    const expenses = fromPaise(totalsPaise.expensePaise);
    const savings = subtractMoney(income, expenses);

    const closingBalance = subtractMoney(currentLiquidity, fromPaise(afterNetPaise));
    const openingBalance = subtractMoney(closingBalance, savings);

    const dailyTrends = buildDailySeries(
      monthRows,
      resolved.year,
      resolved.month,
      currentRange.daysInMonth,
    );

    const prevTotals = sumIncomeExpensePaise(prevMonthRows);
    const incomeVsExpenseSeries: IncomeExpensePoint[] = [
      {
        periodKey: formatMonthKey(prevYear, prevMonth),
        label: formatShortMonth(prevMonth),
        income: fromPaise(prevTotals.incomePaise),
        expense: fromPaise(prevTotals.expensePaise),
      },
      {
        periodKey: formatMonthKey(resolved.year, resolved.month),
        label: formatShortMonth(resolved.month),
        income,
        expense: expenses,
      },
    ];

    return {
      month: resolved.month,
      year: resolved.year,
      periodLabel: formatMonthLabel(resolved.year, resolved.month),
      timezone: TIMEZONE_KOLKATA,
      generatedAt: new Date().toISOString(),
      totals: {
        income,
        expenses,
        savings,
        openingBalance,
        closingBalance,
        transactionCount: monthRows.length,
      },
      previousMonthComparison: buildComparisonDelta(
        income,
        expenses,
        savings,
        prevMonthRows,
      ),
      categoryBreakdown: buildCategoryBreakdown(monthRows, totalsPaise.expensePaise),
      dailyTrends,
      incomeVsExpenseSeries,
      transactions: monthRows.map(toTransactionDto),
    };
  }

  async getQuarterlyReport(
    userId: string,
    quarter?: number,
    year?: number,
  ): Promise<QuarterlyReportResponse> {
    const resolved = resolveQuarterYear(quarter, year);
    const currentRange = getQuarterUtcRange(resolved.year, resolved.quarter);
    const prevQuarter = (resolved.quarter === 1 ? 4 : resolved.quarter - 1) as
      | 1
      | 2
      | 3
      | 4;
    const prevYear = resolved.quarter === 1 ? resolved.year - 1 : resolved.year;
    const prevRange = getQuarterUtcRange(prevYear, prevQuarter);

    const [quarterRows, prevQuarterRows] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          userId,
          transactionDate: {
            gte: currentRange.start,
            lt: currentRange.endExclusive,
          },
        },
        include: TRANSACTION_INCLUDE,
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      }) as Promise<TransactionRow[]>,
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ['INCOME', 'EXPENSE'] },
          transactionDate: {
            gte: prevRange.start,
            lt: prevRange.endExclusive,
          },
        },
        include: TRANSACTION_INCLUDE,
      }) as Promise<TransactionRow[]>,
    ]);

    const totalsPaise = sumIncomeExpensePaise(quarterRows);
    const income = fromPaise(totalsPaise.incomePaise);
    const expenses = fromPaise(totalsPaise.expensePaise);
    const savings = subtractMoney(income, expenses);

    const monthlyMap = new Map<
      string,
      { month: number; incomePaise: number; expensePaise: number }
    >();
    for (const m of currentRange.months) {
      monthlyMap.set(formatMonthKey(resolved.year, m), {
        month: m,
        incomePaise: 0,
        expensePaise: 0,
      });
    }

    for (const row of quarterRows) {
      if (row.type === 'TRANSFER') {
        continue;
      }
      const ist = getKolkataParts(row.transactionDate);
      const bucket = monthlyMap.get(ist.monthKey);
      if (!bucket) {
        continue;
      }
      const paise = toPaise(decimalToNumber(row.amount));
      if (row.type === 'INCOME') {
        bucket.incomePaise += paise;
      } else {
        bucket.expensePaise += paise;
      }
    }

    const monthlyComparison: MonthlySpendingSummary[] = Array.from(monthlyMap.entries()).map(
      ([monthKey, value]) => {
        const mIncome = fromPaise(value.incomePaise);
        const mExpense = fromPaise(value.expensePaise);
        return {
          monthKey,
          label: formatShortMonth(value.month),
          income: mIncome,
          expense: mExpense,
          net: subtractMoney(mIncome, mExpense),
        };
      },
    );

    return {
      quarter: resolved.quarter,
      year: resolved.year,
      periodLabel: `Q${resolved.quarter} ${resolved.year}`,
      timezone: TIMEZONE_KOLKATA,
      generatedAt: new Date().toISOString(),
      totals: {
        income,
        expenses,
        savings,
        transactionCount: quarterRows.length,
      },
      previousQuarterComparison: buildComparisonDelta(
        income,
        expenses,
        savings,
        prevQuarterRows,
      ),
      monthlyComparison,
      categoryBreakdown: buildCategoryBreakdown(quarterRows, totalsPaise.expensePaise),
      transactions: quarterRows.map(toTransactionDto),
    };
  }

  async getYearlyReport(userId: string, year?: number): Promise<YearlyReportResponse> {
    const resolvedYear = year ?? getKolkataParts(new Date()).year;
    const currentRange = getYearUtcRange(resolvedYear);
    const prevRange = getYearUtcRange(resolvedYear - 1);

    const [yearRows, prevYearRows] = await Promise.all([
      this.prisma.transaction.findMany({
        where: {
          userId,
          transactionDate: {
            gte: currentRange.start,
            lt: currentRange.endExclusive,
          },
        },
        include: TRANSACTION_INCLUDE,
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      }) as Promise<TransactionRow[]>,
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ['INCOME', 'EXPENSE'] },
          transactionDate: {
            gte: prevRange.start,
            lt: prevRange.endExclusive,
          },
        },
        include: TRANSACTION_INCLUDE,
      }) as Promise<TransactionRow[]>,
    ]);

    const totalsPaise = sumIncomeExpensePaise(yearRows);
    const income = fromPaise(totalsPaise.incomePaise);
    const expenses = fromPaise(totalsPaise.expensePaise);
    const savings = subtractMoney(income, expenses);

    const monthlyMap = new Map<
      number,
      { incomePaise: number; expensePaise: number }
    >();
    for (let m = 1; m <= 12; m += 1) {
      monthlyMap.set(m, { incomePaise: 0, expensePaise: 0 });
    }

    for (const row of yearRows) {
      if (row.type === 'TRANSFER') {
        continue;
      }
      const ist = getKolkataParts(row.transactionDate);
      const bucket = monthlyMap.get(ist.month);
      if (!bucket) {
        continue;
      }
      const paise = toPaise(decimalToNumber(row.amount));
      if (row.type === 'INCOME') {
        bucket.incomePaise += paise;
      } else {
        bucket.expensePaise += paise;
      }
    }

    const monthlyComparison: MonthlySpendingSummary[] = Array.from(monthlyMap.entries()).map(
      ([m, value]) => {
        const mIncome = fromPaise(value.incomePaise);
        const mExpense = fromPaise(value.expensePaise);
        return {
          monthKey: formatMonthKey(resolvedYear, m),
          label: formatShortMonth(m),
          income: mIncome,
          expense: mExpense,
          net: subtractMoney(mIncome, mExpense),
        };
      },
    );

    const activeExpenseMonths = monthlyComparison.filter((item) => item.expense > 0);
    const highestSpendingMonth =
      activeExpenseMonths.length > 0
        ? activeExpenseMonths.reduce((max, item) =>
            item.expense > max.expense ? item : max,
          )
        : null;
    const lowestSpendingMonth =
      activeExpenseMonths.length > 0
        ? activeExpenseMonths.reduce((min, item) =>
            item.expense < min.expense ? item : min,
          )
        : null;

    return {
      year: resolvedYear,
      periodLabel: `FY ${resolvedYear}`,
      timezone: TIMEZONE_KOLKATA,
      generatedAt: new Date().toISOString(),
      totals: {
        income,
        expenses,
        savings,
        transactionCount: yearRows.length,
      },
      previousYearComparison: buildComparisonDelta(
        income,
        expenses,
        savings,
        prevYearRows,
      ),
      monthlyComparison,
      highestSpendingMonth,
      lowestSpendingMonth,
      topSpendingCategories: buildCategoryBreakdown(yearRows, totalsPaise.expensePaise),
    };
  }

  async getCustomReport(
    userId: string,
    query: CustomReportQuery,
  ): Promise<CustomReportResponse> {
    const parts = getKolkataParts(new Date());
    const defaultStart = `${parts.year}-${String(parts.month).padStart(2, '0')}-01`;
    const defaultEnd = parts.isoDate;

    const startDate = parseStartDateBoundary(query.startDate ?? defaultStart);
    const endDate = parseEndDateBoundary(query.endDate ?? defaultEnd);

    if (startDate > endDate) {
      throw new HttpError(400, 'INVALID_DATE_RANGE', 'startDate must be before or equal to endDate');
    }

    const rows = (await this.prisma.transaction.findMany({
      where: {
        userId,
        ...(query.type ? { type: query.type } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.accountId
          ? {
              OR: [
                { accountId: query.accountId },
                { transferAccountId: query.accountId },
              ],
            }
          : {}),
        transactionDate: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: TRANSACTION_INCLUDE,
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
    })) as TransactionRow[];

    const totalsPaise = sumIncomeExpensePaise(rows);
    const income = fromPaise(totalsPaise.incomePaise);
    const expenses = fromPaise(totalsPaise.expensePaise);
    const savings = subtractMoney(income, expenses);

    return {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      timezone: TIMEZONE_KOLKATA,
      generatedAt: new Date().toISOString(),
      filters: {
        type: query.type,
        categoryId: query.categoryId,
        accountId: query.accountId,
      },
      totals: {
        income,
        expenses,
        savings,
        transactionCount: rows.length,
      },
      categoryBreakdown: buildCategoryBreakdown(rows, totalsPaise.expensePaise),
      dailyTrends: buildDailySeries(rows),
      transactions: rows.map(toTransactionDto),
    };
  }
}
