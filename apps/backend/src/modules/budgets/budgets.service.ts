import {
  addMoney,
  buildPeriodKey,
  calculateUtilizationPercent,
  fromPaise,
  getBudgetAlertLevel,
  getKolkataParts,
  subtractMoney,
  sumMoney,
  toPaise,
  type BudgetDto,
  type BudgetHistoryResponse,
  type BudgetPeriodType,
  type BudgetsSummaryResponse,
  type UpdateBudgetInput,
  type UpsertBudgetInput,
} from '@spendwise/shared';
import {
  decimalToNumber,
  toDecimalInput,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import {
  getMonthUtcRange,
  getQuarterUtcRange,
  getYearUtcRange,
  resolveMonthYear,
  resolveQuarterYear,
} from '../../utils/dates.js';

interface BudgetRow {
  id: string;
  categoryId: string | null;
  scopeKey: string;
  periodType: BudgetPeriodType;
  periodKey: string;
  month: number;
  year: number;
  amount: Parameters<typeof decimalToNumber>[0];
  rolloverEnabled: boolean;
  category: {
    id: string;
    name: string;
    icon: string;
    color: string;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

function buildBudgetDto(
  row: BudgetRow,
  spentAmount: number,
  rolloverAmount: number,
): BudgetDto {
  const limitAmount = decimalToNumber(row.amount);
  const effectiveLimitAmount = addMoney(limitAmount, rolloverAmount);
  return {
    id: row.id,
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? null,
    categoryIcon: row.category?.icon ?? null,
    categoryColor: row.category?.color ?? null,
    periodType: row.periodType,
    periodKey: row.periodKey,
    month: row.month,
    year: row.year,
    limitAmount,
    rolloverEnabled: row.rolloverEnabled,
    rolloverAmount,
    effectiveLimitAmount,
    spentAmount,
    remainingAmount: subtractMoney(effectiveLimitAmount, spentAmount),
    utilizationPercent: calculateUtilizationPercent(spentAmount, effectiveLimitAmount),
    alertLevel: getBudgetAlertLevel(spentAmount, effectiveLimitAmount),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function getPeriodRange(
  periodType: BudgetPeriodType,
  year: number,
  monthOrQuarter: number,
): { start: Date; endExclusive: Date; month: number; quarter?: number } {
  if (periodType === 'YEARLY') {
    const { start, endExclusive } = getYearUtcRange(year);
    return { start, endExclusive, month: 1 };
  }
  if (periodType === 'QUARTERLY') {
    const q = monthOrQuarter as 1 | 2 | 3 | 4;
    const { start, endExclusive, months } = getQuarterUtcRange(year, q);
    return { start, endExclusive, month: months[0], quarter: q };
  }
  const { start, endExclusive } = getMonthUtcRange(year, monthOrQuarter);
  return { start, endExclusive, month: monthOrQuarter };
}

function getPreviousPeriodReference(
  periodType: BudgetPeriodType,
  year: number,
  monthOrQuarter: number,
): { year: number; monthOrQuarter: number; periodKey: string } {
  if (periodType === 'YEARLY') {
    const prevYear = year - 1;
    return {
      year: prevYear,
      monthOrQuarter: 1,
      periodKey: buildPeriodKey('YEARLY', prevYear, 1),
    };
  }
  if (periodType === 'QUARTERLY') {
    const prevQuarter = monthOrQuarter === 1 ? 4 : monthOrQuarter - 1;
    const prevYear = monthOrQuarter === 1 ? year - 1 : year;
    return {
      year: prevYear,
      monthOrQuarter: prevQuarter,
      periodKey: buildPeriodKey('QUARTERLY', prevYear, prevQuarter),
    };
  }
  const prevMonth = monthOrQuarter === 1 ? 12 : monthOrQuarter - 1;
  const prevYear = monthOrQuarter === 1 ? year - 1 : year;
  return {
    year: prevYear,
    monthOrQuarter: prevMonth,
    periodKey: buildPeriodKey('MONTHLY', prevYear, prevMonth),
  };
}

export class BudgetsService {
  constructor(private readonly prisma: SpendWisePrismaClient) {}

  private async getRangeExpenseTotals(
    userId: string,
    start: Date,
    endExclusive: Date,
  ): Promise<{ totalExpenses: number; spentByCategory: Map<string, number> }> {
    const expenses = await this.prisma.transaction.findMany({
      where: {
        userId,
        type: 'EXPENSE',
        transactionDate: {
          gte: start,
          lt: endExclusive,
        },
      },
      select: {
        categoryId: true,
        amount: true,
      },
    });

    const paiseByCategory = new Map<string, number>();
    let totalPaise = 0;

    for (const expense of expenses) {
      const amountPaise = toPaise(decimalToNumber(expense.amount));
      totalPaise += amountPaise;
      if (expense.categoryId) {
        paiseByCategory.set(
          expense.categoryId,
          (paiseByCategory.get(expense.categoryId) ?? 0) + amountPaise,
        );
      }
    }

    const spentByCategory = new Map<string, number>();
    for (const [categoryId, paise] of paiseByCategory.entries()) {
      spentByCategory.set(categoryId, fromPaise(paise));
    }

    return {
      totalExpenses: fromPaise(totalPaise),
      spentByCategory,
    };
  }

  private async computeRolloverForBudget(
    userId: string,
    row: BudgetRow,
  ): Promise<number> {
    if (!row.rolloverEnabled) {
      return 0;
    }

    const currentSelector =
      row.periodType === 'QUARTERLY'
        ? Math.floor((row.month - 1) / 3) + 1
        : row.month;
    const prev = getPreviousPeriodReference(row.periodType, row.year, currentSelector);

    const prevBudget = await this.prisma.budget.findFirst({
      where: {
        userId,
        periodType: row.periodType,
        periodKey: prev.periodKey,
        scopeKey: row.scopeKey,
      },
    });
    if (!prevBudget) {
      return 0;
    }

    const prevRange = getPeriodRange(
      row.periodType,
      prev.year,
      prev.monthOrQuarter,
    );
    const prevExpenses = await this.getRangeExpenseTotals(
      userId,
      prevRange.start,
      prevRange.endExclusive,
    );
    const prevSpent =
      row.categoryId === null
        ? prevExpenses.totalExpenses
        : (prevExpenses.spentByCategory.get(row.categoryId) ?? 0);

    const unspent = subtractMoney(decimalToNumber(prevBudget.amount), prevSpent);
    return unspent > 0 ? unspent : 0;
  }

  async getBudgetsSummary(
    userId: string,
    month?: number,
    year?: number,
    periodType: BudgetPeriodType = 'MONTHLY',
    quarter?: number,
  ): Promise<BudgetsSummaryResponse> {
    const resolvedMonthYear = resolveMonthYear(month, year);
    const resolvedQuarterYear = resolveQuarterYear(quarter, resolvedMonthYear.year);
    const selector =
      periodType === 'QUARTERLY'
        ? resolvedQuarterYear.quarter
        : periodType === 'YEARLY'
          ? 1
          : resolvedMonthYear.month;

    const periodKey = buildPeriodKey(periodType, resolvedMonthYear.year, selector);
    const periodRange = getPeriodRange(periodType, resolvedMonthYear.year, selector);

    const [budgets, expenseTotals] = await Promise.all([
      this.prisma.budget.findMany({
        where: {
          userId,
          periodType,
          periodKey,
        },
        include: {
          category: { select: { id: true, name: true, icon: true, color: true } },
        },
        orderBy: [{ categoryId: 'asc' }, { createdAt: 'asc' }],
      }),
      this.getRangeExpenseTotals(userId, periodRange.start, periodRange.endExclusive),
    ]);

    let overallBudget: BudgetDto | null = null;
    const categoryBudgets: BudgetDto[] = [];

    for (const row of budgets as BudgetRow[]) {
      const rolloverAmount = await this.computeRolloverForBudget(userId, row);
      if (row.categoryId === null) {
        overallBudget = buildBudgetDto(row, expenseTotals.totalExpenses, rolloverAmount);
      } else {
        const spent = expenseTotals.spentByCategory.get(row.categoryId) ?? 0;
        categoryBudgets.push(buildBudgetDto(row, spent, rolloverAmount));
      }
    }

    categoryBudgets.sort((a, b) => b.utilizationPercent - a.utilizationPercent);

    const allBudgets = [...(overallBudget ? [overallBudget] : []), ...categoryBudgets];
    const alerts = allBudgets.filter((budget) => budget.alertLevel !== 'OK');

    return {
      periodType,
      periodKey,
      month: periodRange.month,
      year: resolvedMonthYear.year,
      quarter: periodRange.quarter,
      overallBudget,
      categoryBudgets,
      totalPeriodExpenses: sumMoney([expenseTotals.totalExpenses]),
      totalMonthExpenses: sumMoney([expenseTotals.totalExpenses]),
      alerts,
    };
  }

  async getBudgetHistory(userId: string): Promise<BudgetHistoryResponse> {
    const rows = (await this.prisma.budget.findMany({
      where: { userId },
      include: {
        category: { select: { id: true, name: true, icon: true, color: true } },
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }, { createdAt: 'desc' }],
    })) as BudgetRow[];

    const rangeCache = new Map<
      string,
      { totalExpenses: number; spentByCategory: Map<string, number> }
    >();

    const items: BudgetDto[] = [];
    for (const row of rows) {
      const cacheKey = `${row.periodType}:${row.periodKey}`;
      let totals = rangeCache.get(cacheKey);
      if (!totals) {
        const selector =
          row.periodType === 'QUARTERLY'
            ? Math.floor((row.month - 1) / 3) + 1
            : row.month;
        const range = getPeriodRange(row.periodType, row.year, selector);
        totals = await this.getRangeExpenseTotals(userId, range.start, range.endExclusive);
        rangeCache.set(cacheKey, totals);
      }
      const spent =
        row.categoryId === null
          ? totals.totalExpenses
          : (totals.spentByCategory.get(row.categoryId) ?? 0);
      const rollover = await this.computeRolloverForBudget(userId, row);
      items.push(buildBudgetDto(row, spent, rollover));
    }

    return { items };
  }

  async upsertBudget(userId: string, input: UpsertBudgetInput): Promise<BudgetDto> {
    const categoryId = input.categoryId ?? null;
    if (categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: categoryId, userId },
      });
      if (!category) {
        throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
      }
      if (category.type !== 'EXPENSE') {
        throw new HttpError(
          400,
          'INVALID_BUDGET_CATEGORY',
          'Budgets can only be set for expense categories',
        );
      }
    }

    const parts = getKolkataParts(new Date());
    const periodType = input.periodType ?? 'MONTHLY';
    const selector =
      periodType === 'QUARTERLY'
        ? (input.quarter ?? parts.quarter)
        : periodType === 'YEARLY'
          ? 1
          : (input.month ?? parts.month);
    const periodKey = buildPeriodKey(periodType, input.year, selector);
    const periodRange = getPeriodRange(periodType, input.year, selector);
    const scopeKey = categoryId ?? 'OVERALL';

    const saved = (await this.prisma.budget.upsert({
      where: {
        userId_periodType_periodKey_scopeKey: {
          userId,
          periodType,
          periodKey,
          scopeKey,
        },
      },
      create: {
        userId,
        categoryId,
        scopeKey,
        periodType,
        periodKey,
        month: periodRange.month,
        year: input.year,
        amount: toDecimalInput(input.amount),
        rolloverEnabled: Boolean(input.rolloverEnabled),
      },
      update: {
        amount: toDecimalInput(input.amount),
        rolloverEnabled: Boolean(input.rolloverEnabled),
      },
      include: {
        category: { select: { id: true, name: true, icon: true, color: true } },
      },
    })) as BudgetRow;

    const expenseTotals = await this.getRangeExpenseTotals(
      userId,
      periodRange.start,
      periodRange.endExclusive,
    );
    const spent =
      categoryId === null
        ? expenseTotals.totalExpenses
        : (expenseTotals.spentByCategory.get(categoryId) ?? 0);
    const rollover = await this.computeRolloverForBudget(userId, saved);

    return buildBudgetDto(saved, spent, rollover);
  }

  async updateBudget(
    userId: string,
    budgetId: string,
    input: UpdateBudgetInput,
  ): Promise<BudgetDto> {
    const existing = await this.prisma.budget.findFirst({
      where: { id: budgetId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'BUDGET_NOT_FOUND', 'Budget not found');
    }

    const updated = (await this.prisma.budget.update({
      where: { id: existing.id },
      data: {
        ...(input.amount !== undefined ? { amount: toDecimalInput(input.amount) } : {}),
        ...(input.rolloverEnabled !== undefined
          ? { rolloverEnabled: input.rolloverEnabled }
          : {}),
      },
      include: {
        category: { select: { id: true, name: true, icon: true, color: true } },
      },
    })) as BudgetRow;

    const selector =
      updated.periodType === 'QUARTERLY'
        ? Math.floor((updated.month - 1) / 3) + 1
        : updated.month;
    const range = getPeriodRange(updated.periodType, updated.year, selector);
    const expenseTotals = await this.getRangeExpenseTotals(
      userId,
      range.start,
      range.endExclusive,
    );
    const spent =
      updated.categoryId === null
        ? expenseTotals.totalExpenses
        : (expenseTotals.spentByCategory.get(updated.categoryId) ?? 0);
    const rollover = await this.computeRolloverForBudget(userId, updated);

    return buildBudgetDto(updated, spent, rollover);
  }

  async deleteBudget(userId: string, budgetId: string): Promise<void> {
    const existing = await this.prisma.budget.findFirst({
      where: { id: budgetId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'BUDGET_NOT_FOUND', 'Budget not found');
    }
    await this.prisma.budget.delete({ where: { id: existing.id } });
  }
}
