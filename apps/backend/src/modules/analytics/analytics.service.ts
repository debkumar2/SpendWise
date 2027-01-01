import {
  fromPaise,
  getKolkataParts,
  kolkataLocalToUtc,
  subtractMoney,
  sumMoney,
  toPaise,
  type AnalyticsOverviewResponse,
  type AnalyticsQuery,
  type CategorySpendingPoint,
  type CounterpartySummaryPoint,
  type DashboardSummaryResponse,
  type IncomeExpensePoint,
  type MonthlySpendingSummary,
  type TransactionType,
} from '@spendwise/shared';
import {
  decimalToNumber,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import {
  formatMonthKey,
  formatMonthLabel,
  getMonthUtcRange,
  getTrailingMonths,
  parseEndDateBoundary,
  parseStartDateBoundary,
  resolveMonthYear,
} from '../../utils/dates.js';
import type { BudgetsService } from '../budgets/budgets.service.js';
import { toTransactionDto, TRANSACTION_INCLUDE, type TransactionRow } from '../transactions/transactions.service.js';

interface AggregatableTransaction {
  title: string;
  merchant: string | null;
  amount: Parameters<typeof decimalToNumber>[0];
  type: TransactionType;
  transactionDate: Date;
  category: {
    id: string;
    name: string;
    icon: string;
    color: string;
  } | null;
}

function buildCounterpartyBreakdown(
  rows: AggregatableTransaction[],
  targetType: 'INCOME' | 'EXPENSE',
  totalPaise: number,
  limit = 8,
): CounterpartySummaryPoint[] {
  const map = new Map<string, { label: string; paise: number; count: number }>();

  for (const row of rows) {
    if (row.type !== targetType) {
      continue;
    }
    const rawLabel = (row.merchant?.trim() || row.title.trim() || 'Other').slice(0, 60);
    const key = rawLabel.toLowerCase();
    const paise = toPaise(decimalToNumber(row.amount));
    const existing = map.get(key);
    if (existing) {
      existing.paise += paise;
      existing.count += 1;
    } else {
      map.set(key, {
        label: rawLabel,
        paise,
        count: 1,
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.paise - a.paise)
    .slice(0, limit)
    .map((entry) => ({
      label: entry.label,
      amount: fromPaise(entry.paise),
      count: entry.count,
      percentage:
        totalPaise > 0
          ? Number(((entry.paise / totalPaise) * 100).toFixed(1))
          : 0,
    }));
}

export function buildCategoryBreakdown(
  rows: AggregatableTransaction[],
  totalExpensePaise: number,
): CategorySpendingPoint[] {
  const map = new Map<
    string,
    { categoryId: string; categoryName: string; color: string; icon: string; paise: number }
  >();

  for (const row of rows) {
    if (row.type !== 'EXPENSE' || !row.category) {
      continue;
    }
    const paise = toPaise(decimalToNumber(row.amount));
    const existing = map.get(row.category.id);
    if (existing) {
      existing.paise += paise;
    } else {
      map.set(row.category.id, {
        categoryId: row.category.id,
        categoryName: row.category.name,
        color: row.category.color,
        icon: row.category.icon,
        paise,
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.paise - a.paise)
    .map((entry) => ({
      categoryId: entry.categoryId,
      categoryName: entry.categoryName,
      color: entry.color,
      icon: entry.icon,
      amount: fromPaise(entry.paise),
      percentage:
        totalExpensePaise > 0
          ? Number(((entry.paise / totalExpensePaise) * 100).toFixed(1))
          : 0,
    }));
}

export class AnalyticsService {
  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly budgetsService: BudgetsService,
  ) {}

  async getDashboardSummary(
    userId: string,
    month?: number,
    year?: number,
  ): Promise<DashboardSummaryResponse> {
    const resolved = resolveMonthYear(month, year);
    const { start: monthStart, endExclusive: monthEnd } = getMonthUtcRange(
      resolved.year,
      resolved.month,
    );
    const trailingSlots = getTrailingMonths(resolved.year, resolved.month, 6);
    const firstSlot = trailingSlots[0]!;
    const { start: seriesStart } = getMonthUtcRange(firstSlot.year, firstSlot.month);

    const [accounts, seriesRows, recentRows, budgetsSummary] = await Promise.all([
      this.prisma.account.findMany({
        where: { userId },
        select: { balance: true },
      }),
      this.prisma.transaction.findMany({
        where: {
          userId,
          type: { in: ['INCOME', 'EXPENSE'] },
          transactionDate: {
            gte: seriesStart,
            lt: monthEnd,
          },
        },
        select: {
          title: true,
          merchant: true,
          amount: true,
          type: true,
          transactionDate: true,
          category: { select: { id: true, name: true, icon: true, color: true } },
        },
      }),
      this.prisma.transaction.findMany({
        where: { userId },
        include: TRANSACTION_INCLUDE,
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
        take: 5,
      }),
      this.budgetsService.getBudgetsSummary(userId, resolved.month, resolved.year),
    ]);

    const totalAvailableBalance = sumMoney(
      accounts.map((account) => decimalToNumber(account.balance)),
    );

    const monthRows = (seriesRows as AggregatableTransaction[]).filter(
      (row) => row.transactionDate >= monthStart && row.transactionDate < monthEnd,
    );

    let monthIncomePaise = 0;
    let monthExpensePaise = 0;
    for (const row of monthRows) {
      const paise = toPaise(decimalToNumber(row.amount));
      if (row.type === 'INCOME') {
        monthIncomePaise += paise;
      } else if (row.type === 'EXPENSE') {
        monthExpensePaise += paise;
      }
    }

    const bucketMap = new Map<string, { incomePaise: number; expensePaise: number }>();
    for (const slot of trailingSlots) {
      bucketMap.set(slot.monthKey, { incomePaise: 0, expensePaise: 0 });
    }

    for (const row of seriesRows as AggregatableTransaction[]) {
      const ist = getKolkataParts(row.transactionDate);
      const bucket = bucketMap.get(ist.monthKey);
      if (!bucket) {
        continue;
      }
      const paise = toPaise(decimalToNumber(row.amount));
      if (row.type === 'INCOME') {
        bucket.incomePaise += paise;
      } else if (row.type === 'EXPENSE') {
        bucket.expensePaise += paise;
      }
    }

    const incomeVsExpenseSeries: IncomeExpensePoint[] = trailingSlots.map((slot) => {
      const bucket = bucketMap.get(slot.monthKey)!;
      return {
        label: slot.label,
        periodKey: slot.monthKey,
        income: fromPaise(bucket.incomePaise),
        expense: fromPaise(bucket.expensePaise),
      };
    });

    const monthlyIncome = fromPaise(monthIncomePaise);
    const monthlyExpenses = fromPaise(monthExpensePaise);

    return {
      month: resolved.month,
      year: resolved.year,
      totalAvailableBalance,
      monthlyIncome,
      monthlyExpenses,
      netSavings: subtractMoney(monthlyIncome, monthlyExpenses),
      remainingMonthlyBudget: budgetsSummary.overallBudget
        ? budgetsSummary.overallBudget.remainingAmount
        : null,
      overallBudget: budgetsSummary.overallBudget,
      incomeVsExpenseSeries,
      categoryBreakdown: buildCategoryBreakdown(monthRows, monthExpensePaise),
      incomeSources: buildCounterpartyBreakdown(monthRows, 'INCOME', monthIncomePaise),
      expenseMerchants: buildCounterpartyBreakdown(monthRows, 'EXPENSE', monthExpensePaise),
      recentTransactions: recentRows.map((row) =>
        toTransactionDto(row as TransactionRow),
      ),
      accountCount: accounts.length,
    };
  }

  async getAnalyticsOverview(
    userId: string,
    query: AnalyticsQuery,
  ): Promise<AnalyticsOverviewResponse> {
    const nowParts = getKolkataParts(new Date());
    const defaultEnd = kolkataLocalToUtc(
      nowParts.year,
      nowParts.month,
      nowParts.day,
      23,
      59,
      59,
      999,
    );
    const startRef = new Date(Date.UTC(nowParts.year, nowParts.month - 6, 1));
    const defaultStart = kolkataLocalToUtc(
      startRef.getUTCFullYear(),
      startRef.getUTCMonth() + 1,
      1,
      0,
      0,
      0,
      0,
    );

    const startDate = query.startDate
      ? parseStartDateBoundary(query.startDate)
      : defaultStart;
    const endDate = query.endDate ? parseEndDateBoundary(query.endDate) : defaultEnd;

    if (startDate > endDate) {
      throw new HttpError(400, 'INVALID_DATE_RANGE', 'startDate must be before or equal to endDate');
    }

    const rows = (await this.prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['INCOME', 'EXPENSE'] },
        transactionDate: {
          gte: startDate,
          lte: endDate,
        },
      },
      select: {
        amount: true,
        type: true,
        transactionDate: true,
        category: { select: { id: true, name: true, icon: true, color: true } },
      },
      orderBy: { transactionDate: 'asc' },
    })) as AggregatableTransaction[];

    let totalIncomePaise = 0;
    let totalExpensePaise = 0;
    const seriesMap = new Map<
      string,
      { label: string; incomePaise: number; expensePaise: number }
    >();
    const monthlyMap = new Map<
      string,
      { year: number; month: number; incomePaise: number; expensePaise: number }
    >();

    for (const row of rows) {
      const paise = toPaise(decimalToNumber(row.amount));
      if (row.type === 'INCOME') {
        totalIncomePaise += paise;
      } else if (row.type === 'EXPENSE') {
        totalExpensePaise += paise;
      }

      const ist = getKolkataParts(row.transactionDate);
      const monthKey = formatMonthKey(ist.year, ist.month);

      const monthBucket = monthlyMap.get(monthKey) ?? {
        year: ist.year,
        month: ist.month,
        incomePaise: 0,
        expensePaise: 0,
      };
      if (row.type === 'INCOME') {
        monthBucket.incomePaise += paise;
      } else if (row.type === 'EXPENSE') {
        monthBucket.expensePaise += paise;
      }
      monthlyMap.set(monthKey, monthBucket);

      const periodKey = query.granularity === 'day' ? ist.isoDate : monthKey;
      const label =
        query.granularity === 'day'
          ? ist.isoDate.slice(5, 10)
          : formatMonthLabel(ist.year, ist.month);

      const seriesBucket = seriesMap.get(periodKey) ?? {
        label,
        incomePaise: 0,
        expensePaise: 0,
      };
      if (row.type === 'INCOME') {
        seriesBucket.incomePaise += paise;
      } else if (row.type === 'EXPENSE') {
        seriesBucket.expensePaise += paise;
      }
      seriesMap.set(periodKey, seriesBucket);
    }

    const totalIncome = fromPaise(totalIncomePaise);
    const totalExpense = fromPaise(totalExpensePaise);
    const net = subtractMoney(totalIncome, totalExpense);
    const savingsRatePercent =
      totalIncomePaise > 0
        ? Number((((totalIncomePaise - totalExpensePaise) / totalIncomePaise) * 100).toFixed(1))
        : 0;

    const incomeVsExpenseSeries: IncomeExpensePoint[] = Array.from(seriesMap.entries())
      .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
      .map(([periodKey, value]) => ({
        periodKey,
        label: value.label,
        income: fromPaise(value.incomePaise),
        expense: fromPaise(value.expensePaise),
      }));

    const monthlySummary: MonthlySpendingSummary[] = Array.from(monthlyMap.entries())
      .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
      .map(([monthKey, value]) => {
        const income = fromPaise(value.incomePaise);
        const expense = fromPaise(value.expensePaise);
        return {
          monthKey,
          label: formatMonthLabel(value.year, value.month),
          income,
          expense,
          net: subtractMoney(income, expense),
        };
      });

    return {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      granularity: query.granularity,
      totals: {
        income: totalIncome,
        expense: totalExpense,
        net,
        savingsRatePercent,
        transactionCount: rows.length,
      },
      incomeVsExpenseSeries,
      categorySpending: buildCategoryBreakdown(rows, totalExpensePaise),
      monthlySummary,
    };
  }
}
