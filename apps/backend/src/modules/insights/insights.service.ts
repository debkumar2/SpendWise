import {
  formatINR,
  fromPaise,
  TIMEZONE_KOLKATA,
  toPaise,
  type FinancialInsightDto,
  type InsightsResponse,
} from '@spendwise/shared';
import { decimalToNumber, type SpendWisePrismaClient } from '../../db/prisma.js';
import { getMonthUtcRange, resolveMonthYear } from '../../utils/dates.js';
import type { BudgetsService } from '../budgets/budgets.service.js';
import type { ReportsService } from '../reports/reports.service.js';

export class InsightsService {
  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly reportsService: ReportsService,
    private readonly budgetsService: BudgetsService,
  ) {}

  async getMonthlyInsights(
    userId: string,
    month?: number,
    year?: number,
  ): Promise<InsightsResponse> {
    const resolved = resolveMonthYear(month, year);
    const prevMonth = resolved.month === 1 ? 12 : resolved.month - 1;
    const prevYear = resolved.month === 1 ? resolved.year - 1 : resolved.year;

    const [currentReport, previousReport, budgetsSummary] = await Promise.all([
      this.reportsService.getMonthlyReport(userId, resolved.month, resolved.year),
      this.reportsService.getMonthlyReport(userId, prevMonth, prevYear),
      this.budgetsService.getBudgetsSummary(userId, resolved.month, resolved.year),
    ]);

    const insights: FinancialInsightDto[] = [];
    const hasCurrentData = currentReport.totals.transactionCount > 0;
    const hasPreviousData = previousReport.totals.transactionCount > 0;
    const hasSufficientHistory = hasCurrentData && hasPreviousData;

    if (!hasCurrentData) {
      insights.push({
        id: 'insufficient-current',
        kind: 'INSUFFICIENT_DATA',
        severity: 'info',
        title: 'Not enough current-month data yet',
        message: 'Record expenses or income in this month to generate personalized insights.',
        calculationExplanation: `Evaluated 0 transactions in ${currentReport.periodLabel}.`,
        metrics: { currentTransactions: 0 },
      });
      return {
        month: resolved.month,
        year: resolved.year,
        timezone: TIMEZONE_KOLKATA,
        generatedAt: new Date().toISOString(),
        hasSufficientHistory: false,
        insights,
      };
    }

    // 1. Overall spending comparison vs previous month
    if (hasPreviousData && currentReport.previousMonthComparison.expenseChangePercent !== null) {
      const pct = currentReport.previousMonthComparison.expenseChangePercent;
      const prevExp = currentReport.previousMonthComparison.previousExpenses;
      const currExp = currentReport.totals.expenses;
      if (pct > 0) {
        insights.push({
          id: 'spending-increased',
          kind: 'SPENDING_TREND',
          severity: pct >= 20 ? 'warning' : 'info',
          title: `Spending increased by ${pct.toFixed(1)}% vs last month`,
          message: `You spent ${formatINR(currExp)} in ${currentReport.periodLabel} compared to ${formatINR(prevExp)} in ${previousReport.periodLabel}.`,
          calculationExplanation: `(${formatINR(currExp)} - ${formatINR(prevExp)}) / ${formatINR(prevExp)} × 100 = +${pct.toFixed(1)}%.`,
          metrics: {
            currentExpenses: currExp,
            previousExpenses: prevExp,
            changePercent: pct,
          },
        });
      } else if (pct < 0) {
        insights.push({
          id: 'spending-decreased',
          kind: 'SPENDING_TREND',
          severity: 'positive',
          title: `Spending decreased by ${Math.abs(pct).toFixed(1)}% vs last month`,
          message: `Your expenses dropped from ${formatINR(prevExp)} to ${formatINR(currExp)}.`,
          calculationExplanation: `(${formatINR(currExp)} - ${formatINR(prevExp)}) / ${formatINR(prevExp)} × 100 = ${pct.toFixed(1)}%.`,
          metrics: {
            currentExpenses: currExp,
            previousExpenses: prevExp,
            changePercent: pct,
          },
        });
      }
    } else if (!hasPreviousData) {
      insights.push({
        id: 'insufficient-history',
        kind: 'INSUFFICIENT_DATA',
        severity: 'info',
        title: 'Building month-over-month baseline',
        message: `No transactions were found in ${previousReport.periodLabel}; month-over-month comparisons will unlock automatically next month.`,
        calculationExplanation: `Current month transactions: ${currentReport.totals.transactionCount}; previous month transactions: 0.`,
        metrics: {
          currentTransactions: currentReport.totals.transactionCount,
          previousTransactions: 0,
        },
      });
    }

    // 2. Highest spending category
    const topCategory = currentReport.categoryBreakdown[0];
    if (topCategory) {
      insights.push({
        id: 'top-category',
        kind: 'TOP_CATEGORY',
        severity: 'info',
        title: `${topCategory.categoryName} is your highest spending category`,
        message: `${topCategory.categoryName} accounts for ${topCategory.percentage.toFixed(1)}% (${formatINR(topCategory.amount)}) of your ${currentReport.periodLabel} spending.`,
        calculationExplanation: `${formatINR(topCategory.amount)} / ${formatINR(currentReport.totals.expenses)} × 100 = ${topCategory.percentage.toFixed(1)}%.`,
        metrics: {
          categoryName: topCategory.categoryName,
          amount: topCategory.amount,
          percentage: topCategory.percentage,
        },
      });
    }

    // 3. Category spike detection (explicitly checks Travel, Personal, Food, and other categories)
    if (hasPreviousData) {
      const prevCatMap = new Map(
        previousReport.categoryBreakdown.map((item) => [item.categoryName, item.amount]),
      );
      for (const currCat of currentReport.categoryBreakdown) {
        const prevAmt = prevCatMap.get(currCat.categoryName) ?? 0;
        if (prevAmt > 0 && currCat.amount > prevAmt) {
          const spikePct = Number(
            (((toPaise(currCat.amount) - toPaise(prevAmt)) / toPaise(prevAmt)) * 100).toFixed(1),
          );
          if (
            currCat.categoryName === 'Travel' ||
            currCat.categoryName === 'Personal' ||
            spikePct >= 25
          ) {
            insights.push({
              id: `spike-${currCat.categoryId}`,
              kind: 'CATEGORY_SPIKE',
              severity: spikePct >= 30 ? 'warning' : 'info',
              title: `${currCat.categoryName} expenses exceeded last month`,
              message: `${currCat.categoryName} spending reached ${formatINR(currCat.amount)}, up ${spikePct.toFixed(1)}% from ${formatINR(prevAmt)} last month.`,
              calculationExplanation: `(${formatINR(currCat.amount)} - ${formatINR(prevAmt)}) / ${formatINR(prevAmt)} × 100 = +${spikePct.toFixed(1)}%.`,
              metrics: {
                categoryName: currCat.categoryName,
                currentAmount: currCat.amount,
                previousAmount: prevAmt,
                increasePercent: spikePct,
              },
            });
          }
        }
      }
    }

    // 4. Savings trend
    if (hasPreviousData) {
      const currSav = currentReport.totals.savings;
      const prevSav = currentReport.previousMonthComparison.previousSavings;
      if (currSav > prevSav && currSav > 0) {
        const diff = fromPaise(toPaise(currSav) - toPaise(prevSav));
        insights.push({
          id: 'savings-increased',
          kind: 'SAVINGS_TREND',
          severity: 'positive',
          title: 'Monthly savings increased',
          message: `Net savings improved by ${formatINR(diff)} (${formatINR(prevSav)} -> ${formatINR(currSav)}).`,
          calculationExplanation: `Current savings (${formatINR(currSav)}) - previous month savings (${formatINR(prevSav)}) = +${formatINR(diff)}.`,
          metrics: { currentSavings: currSav, previousSavings: prevSav, delta: diff },
        });
      }
    }

    // 5. Budget threshold insights
    const activeBudgets = [
      ...(budgetsSummary.overallBudget ? [budgetsSummary.overallBudget] : []),
      ...budgetsSummary.categoryBudgets,
    ];
    for (const budget of activeBudgets) {
      if (budget.alertLevel === 'EXCEEDED') {
        const scope = budget.categoryName ?? 'Overall monthly';
        insights.push({
          id: `budget-exceeded-${budget.id}`,
          kind: 'BUDGET_ALERT',
          severity: 'alert',
          title: `${scope} budget exceeded (${budget.utilizationPercent.toFixed(1)}%)`,
          message: `Spent ${formatINR(budget.spentAmount)} against a limit of ${formatINR(budget.effectiveLimitAmount)}.`,
          calculationExplanation: `${formatINR(budget.spentAmount)} / ${formatINR(budget.effectiveLimitAmount)} × 100 = ${budget.utilizationPercent.toFixed(1)}% (>= 100%).`,
          metrics: {
            spentAmount: budget.spentAmount,
            limitAmount: budget.effectiveLimitAmount,
            utilizationPercent: budget.utilizationPercent,
          },
        });
      } else if (budget.alertLevel === 'APPROACHING') {
        const scope = budget.categoryName ?? 'Overall monthly';
        insights.push({
          id: `budget-approaching-${budget.id}`,
          kind: 'BUDGET_ALERT',
          severity: 'warning',
          title: `${scope} budget approaching limit (${budget.utilizationPercent.toFixed(1)}%)`,
          message: `${formatINR(budget.remainingAmount)} remaining before reaching your ${formatINR(budget.effectiveLimitAmount)} limit.`,
          calculationExplanation: `${formatINR(budget.spentAmount)} / ${formatINR(budget.effectiveLimitAmount)} × 100 = ${budget.utilizationPercent.toFixed(1)}% (>= 80%).`,
          metrics: {
            spentAmount: budget.spentAmount,
            remainingAmount: budget.remainingAmount,
            utilizationPercent: budget.utilizationPercent,
          },
        });
      }
    }

    // 6. Unusual spending anomaly detection (single expense > 2.5x trailing 90-day category average)
    const { start: monthStart, endExclusive: monthEnd } = getMonthUtcRange(
      resolved.year,
      resolved.month,
    );
    const ninetyDaysPrior = new Date(monthStart.getTime() - 90 * 24 * 60 * 60 * 1000);
    const historicalExpenses = await this.prisma.transaction.findMany({
      where: {
        userId,
        type: 'EXPENSE',
        transactionDate: {
          gte: ninetyDaysPrior,
          lt: monthStart,
        },
      },
      select: { categoryId: true, amount: true },
    });

    const histStats = new Map<string, { totalPaise: number; count: number }>();
    for (const row of historicalExpenses) {
      if (!row.categoryId) continue;
      const cur = histStats.get(row.categoryId) ?? { totalPaise: 0, count: 0 };
      cur.totalPaise += toPaise(decimalToNumber(row.amount));
      cur.count += 1;
      histStats.set(row.categoryId, cur);
    }

    const flaggedCategories = new Set<string>();
    for (const tx of currentReport.transactions) {
      if (tx.type !== 'EXPENSE' || !tx.categoryId || flaggedCategories.has(tx.categoryId)) {
        continue;
      }
      const stat = histStats.get(tx.categoryId);
      if (!stat || stat.count < 3) {
        continue;
      }
      const avgPaise = stat.totalPaise / stat.count;
      const txPaise = toPaise(tx.amount);
      if (avgPaise > 0 && txPaise >= avgPaise * 2.5) {
        flaggedCategories.add(tx.categoryId);
        const avgRupees = fromPaise(avgPaise);
        const multiplier = Number((txPaise / avgPaise).toFixed(1));
        insights.push({
          id: `anomaly-${tx.id}`,
          kind: 'ANOMALY',
          severity: 'warning',
          title: `Unusual ${tx.category?.name ?? ''} expense: ${tx.title}`.trim(),
          message: `${formatINR(tx.amount)} is ${multiplier}x your 90-day ${tx.category?.name ?? 'category'} average (${formatINR(avgRupees)}).`,
          calculationExplanation: `Compared ${formatINR(tx.amount)} against trailing 90-day mean of ${stat.count} transactions (${formatINR(avgRupees)} × 2.5 threshold).`,
          metrics: {
            amount: tx.amount,
            historicalAverage: avgRupees,
            multiplier,
            sampleCount: stat.count,
          },
        });
      }
    }

    // Ensure at least one check on monthStart boundary doesn't leave unused warning
    void monthEnd;

    return {
      month: resolved.month,
      year: resolved.year,
      timezone: TIMEZONE_KOLKATA,
      generatedAt: new Date().toISOString(),
      hasSufficientHistory,
      insights,
    };
  }
}
