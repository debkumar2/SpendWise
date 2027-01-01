import {
  formatINR,
  getKolkataParts,
  type NotificationAlertDto,
  type NotificationPreferenceDto,
  type NotificationsListResponse,
  type TransactionDto,
  type UpdateNotificationPreferencesInput,
} from '@spendwise/shared';
import {
  decimalToNumber,
  getPrismaErrorCode,
  toDecimalInput,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import type { BudgetsService } from '../budgets/budgets.service.js';
import type { TransactionPostCreateHook } from '../transactions/transactions.service.js';

function toPrefDto(row: {
  budget80Enabled: boolean;
  budget100Enabled: boolean;
  budgetExceededEnabled: boolean;
  recurringReminderEnabled: boolean;
  largeTransactionEnabled: boolean;
  largeTransactionThreshold: Parameters<typeof decimalToNumber>[0];
  monthlyReportEnabled: boolean;
  importCompleteEnabled: boolean;
  duplicateAlertEnabled: boolean;
  upiDetectionEnabled: boolean;
}): NotificationPreferenceDto {
  return {
    budget80Enabled: row.budget80Enabled,
    budget100Enabled: row.budget100Enabled,
    budgetExceededEnabled: row.budgetExceededEnabled,
    recurringReminderEnabled: row.recurringReminderEnabled,
    largeTransactionEnabled: row.largeTransactionEnabled,
    largeTransactionThreshold: decimalToNumber(row.largeTransactionThreshold),
    monthlyReportEnabled: row.monthlyReportEnabled,
    importCompleteEnabled: row.importCompleteEnabled,
    duplicateAlertEnabled: row.duplicateAlertEnabled,
    upiDetectionEnabled: row.upiDetectionEnabled,
  };
}

function toAlertDto(row: {
  id: string;
  eventKey: string;
  type: string;
  title: string;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}): NotificationAlertDto {
  return {
    id: row.id,
    eventKey: row.eventKey,
    type: row.type,
    title: row.title,
    body: row.body,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class NotificationsService implements TransactionPostCreateHook {
  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly budgetsService: BudgetsService,
  ) {}

  async getPreferences(userId: string): Promise<NotificationPreferenceDto> {
    const existing = await this.prisma.notificationPreference.findUnique({
      where: { userId },
    });
    if (existing) {
      return toPrefDto(existing);
    }

    const created = await this.prisma.notificationPreference.create({
      data: {
        userId,
        largeTransactionThreshold: toDecimalInput(5000),
      },
    });
    return toPrefDto(created);
  }

  async updatePreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferenceDto> {
    await this.getPreferences(userId);
    const updated = await this.prisma.notificationPreference.update({
      where: { userId },
      data: {
        ...(input.budget80Enabled !== undefined
          ? { budget80Enabled: input.budget80Enabled }
          : {}),
        ...(input.budget100Enabled !== undefined
          ? { budget100Enabled: input.budget100Enabled }
          : {}),
        ...(input.budgetExceededEnabled !== undefined
          ? { budgetExceededEnabled: input.budgetExceededEnabled }
          : {}),
        ...(input.recurringReminderEnabled !== undefined
          ? { recurringReminderEnabled: input.recurringReminderEnabled }
          : {}),
        ...(input.largeTransactionEnabled !== undefined
          ? { largeTransactionEnabled: input.largeTransactionEnabled }
          : {}),
        ...(input.largeTransactionThreshold !== undefined
          ? {
              largeTransactionThreshold: toDecimalInput(
                input.largeTransactionThreshold,
              ),
            }
          : {}),
        ...(input.monthlyReportEnabled !== undefined
          ? { monthlyReportEnabled: input.monthlyReportEnabled }
          : {}),
        ...(input.importCompleteEnabled !== undefined
          ? { importCompleteEnabled: input.importCompleteEnabled }
          : {}),
        ...(input.duplicateAlertEnabled !== undefined
          ? { duplicateAlertEnabled: input.duplicateAlertEnabled }
          : {}),
        ...(input.upiDetectionEnabled !== undefined
          ? { upiDetectionEnabled: input.upiDetectionEnabled }
          : {}),
      },
    });
    return toPrefDto(updated);
  }

  async listAlerts(userId: string): Promise<NotificationsListResponse> {
    const rows = await this.prisma.notificationEventLog.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });
    const unreadCount = rows.filter((row) => row.readAt === null).length;
    return {
      items: rows.map(toAlertDto),
      unreadCount,
    };
  }

  async markAlertRead(userId: string, alertId: string): Promise<NotificationAlertDto> {
    const existing = await this.prisma.notificationEventLog.findFirst({
      where: { id: alertId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'ALERT_NOT_FOUND', 'Notification alert not found');
    }
    const updated = await this.prisma.notificationEventLog.update({
      where: { id: existing.id },
      data: { readAt: existing.readAt ?? new Date() },
    });
    return toAlertDto(updated);
  }

  async recordAlert(
    userId: string,
    event: {
      eventKey: string;
      type: string;
      title: string;
      body: string;
    },
  ): Promise<NotificationAlertDto | null> {
    const existing = await this.prisma.notificationEventLog.findFirst({
      where: { userId, eventKey: event.eventKey },
    });
    if (existing) {
      return null;
    }

    try {
      const created = await this.prisma.notificationEventLog.create({
        data: {
          userId,
          eventKey: event.eventKey,
          type: event.type,
          title: event.title,
          body: event.body,
        },
      });
      return toAlertDto(created);
    } catch (error) {
      if (getPrismaErrorCode(error) === 'P2002') {
        return null;
      }
      throw error;
    }
  }

  async onTransactionCreated(
    userId: string,
    transaction: TransactionDto,
  ): Promise<void> {
    const prefs = await this.getPreferences(userId);

    if (
      prefs.largeTransactionEnabled &&
      transaction.type === 'EXPENSE' &&
      transaction.amount >= prefs.largeTransactionThreshold
    ) {
      await this.recordAlert(userId, {
        eventKey: `large-tx:${transaction.id}`,
        type: 'LARGE_TRANSACTION',
        title: 'Large Expense Alert',
        body: `${transaction.title} (${formatINR(transaction.amount)}) exceeded your alert threshold of ${formatINR(prefs.largeTransactionThreshold)}.`,
      });
    }

    if (transaction.type !== 'EXPENSE') {
      return;
    }

    const parts = getKolkataParts(new Date(transaction.transactionDate));
    const periodSummaries = await Promise.all([
      this.budgetsService.getBudgetsSummary(userId, parts.month, parts.year, 'MONTHLY'),
      this.budgetsService.getBudgetsSummary(
        userId,
        parts.month,
        parts.year,
        'QUARTERLY',
        parts.quarter,
      ),
      this.budgetsService.getBudgetsSummary(userId, 1, parts.year, 'YEARLY'),
    ]);

    for (const summary of periodSummaries) {
      const budgets = [
        ...(summary.overallBudget ? [summary.overallBudget] : []),
        ...summary.categoryBudgets,
      ];

      for (const budget of budgets) {
        if (
          budget.categoryId !== null &&
          budget.categoryId !== transaction.categoryId
        ) {
          continue;
        }
        const label = budget.categoryName ?? 'Overall';
        const effectiveLimit = budget.effectiveLimitAmount;
        if (effectiveLimit <= 0) {
          continue;
        }

        if (budget.spentAmount > effectiveLimit && prefs.budgetExceededEnabled) {
          await this.recordAlert(userId, {
            eventKey: `budget:${budget.id}:${budget.periodKey}:exceeded`,
            type: 'BUDGET_EXCEEDED',
            title: `${label} Budget Exceeded`,
            body: `${label} spending reached ${formatINR(budget.spentAmount)} (${budget.utilizationPercent.toFixed(0)}%) on a ${formatINR(effectiveLimit)} limit (${budget.periodKey}).`,
          });
        } else if (budget.utilizationPercent >= 100 && prefs.budget100Enabled) {
          await this.recordAlert(userId, {
            eventKey: `budget:${budget.id}:${budget.periodKey}:100`,
            type: 'BUDGET_100',
            title: `${label} Budget Reached 100%`,
            body: `You have used 100% of your ${label} budget (${formatINR(effectiveLimit)}) for ${budget.periodKey}.`,
          });
        } else if (budget.utilizationPercent >= 80 && prefs.budget80Enabled) {
          await this.recordAlert(userId, {
            eventKey: `budget:${budget.id}:${budget.periodKey}:80`,
            type: 'BUDGET_80',
            title: `${label} Budget at ${budget.utilizationPercent.toFixed(0)}%`,
            body: `Approaching ${label} limit: ${formatINR(budget.spentAmount)} of ${formatINR(effectiveLimit)} used (${budget.periodKey}).`,
          });
        }
      }
    }
  }
}
