import {
  computeNextRecurringDate,
  formatINR,
  fromPaise,
  getKolkataParts,
  parseKolkataStartDate,
  toPaise,
  type CategoryType,
  type CreateRecurringRuleInput,
  type PaymentMethod,
  type RecurringFrequency,
  type RecurringListResponse,
  type RecurringRuleDto,
  type UpdateRecurringRuleInput,
} from '@spendwise/shared';
import {
  decimalToNumber,
  toDecimalInput,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { TRANSACTION_INCLUDE } from '../transactions/transactions.service.js';

interface RecurringRuleRow {
  id: string;
  userId: string;
  accountId: string;
  categoryId: string;
  title: string;
  merchant: string | null;
  amount: Parameters<typeof decimalToNumber>[0];
  type: CategoryType;
  paymentMethod: PaymentMethod;
  frequency: RecurringFrequency;
  startDate: Date;
  nextDueDate: Date;
  lastProcessedDate: Date | null;
  isPaused: boolean;
  notes: string | null;
  account: { id: string; name: string };
  category: { id: string; name: string; icon: string; color: string };
  createdAt: Date;
  updatedAt: Date;
}

const RULE_INCLUDE = {
  account: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, icon: true, color: true } },
} as const;

function toRuleDto(row: RecurringRuleRow): RecurringRuleDto {
  return {
    id: row.id,
    title: row.title,
    merchant: row.merchant,
    amount: decimalToNumber(row.amount),
    type: row.type,
    paymentMethod: row.paymentMethod,
    frequency: row.frequency,
    startDate: row.startDate.toISOString(),
    nextDueDate: row.nextDueDate.toISOString(),
    lastProcessedDate: row.lastProcessedDate ? row.lastProcessedDate.toISOString() : null,
    isPaused: row.isPaused,
    notes: row.notes,
    accountId: row.accountId,
    categoryId: row.categoryId,
    accountName: row.account.name,
    categoryName: row.category.name,
    categoryIcon: row.category.icon,
    categoryColor: row.category.color,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class RecurringService {
  private schedulerTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly notificationsService?: NotificationsService,
  ) {}

  async listRules(userId: string): Promise<RecurringListResponse> {
    const rows = (await this.prisma.recurringRule.findMany({
      where: { userId },
      include: RULE_INCLUDE,
      orderBy: [{ isPaused: 'asc' }, { nextDueDate: 'asc' }],
    })) as RecurringRuleRow[];
    return { items: rows.map(toRuleDto) };
  }

  async createRule(
    userId: string,
    input: CreateRecurringRuleInput,
  ): Promise<RecurringRuleDto> {
    const startDate = parseKolkataStartDate(input.startDate);
    if (Number.isNaN(startDate.getTime())) {
      throw new HttpError(400, 'INVALID_DATE', 'Invalid startDate');
    }

    const [account, category] = await Promise.all([
      this.prisma.account.findFirst({ where: { id: input.accountId, userId } }),
      this.prisma.category.findFirst({ where: { id: input.categoryId, userId } }),
    ]);
    if (!account) {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Selected account not found');
    }
    if (!category) {
      throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Selected category not found');
    }
    if (category.type !== input.type) {
      throw new HttpError(
        400,
        'CATEGORY_TYPE_MISMATCH',
        `Category "${category.name}" does not match ${input.type}`,
      );
    }

    const created = (await this.prisma.recurringRule.create({
      data: {
        userId,
        accountId: account.id,
        categoryId: category.id,
        title: input.title,
        merchant: input.merchant?.trim() || null,
        amount: toDecimalInput(input.amount),
        type: input.type,
        paymentMethod: input.paymentMethod,
        frequency: input.frequency,
        startDate,
        nextDueDate: startDate,
        notes: input.notes?.trim() || null,
      },
      include: RULE_INCLUDE,
    })) as RecurringRuleRow;

    return toRuleDto(created);
  }

  async updateRule(
    userId: string,
    ruleId: string,
    input: UpdateRecurringRuleInput,
  ): Promise<RecurringRuleDto> {
    const existing = await this.prisma.recurringRule.findFirst({
      where: { id: ruleId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'RECURRING_RULE_NOT_FOUND', 'Recurring schedule not found');
    }

    const nextType = input.type ?? existing.type;
    const nextCategoryId = input.categoryId ?? existing.categoryId;
    const nextAccountId = input.accountId ?? existing.accountId;

    const [account, category] = await Promise.all([
      this.prisma.account.findFirst({ where: { id: nextAccountId, userId } }),
      this.prisma.category.findFirst({ where: { id: nextCategoryId, userId } }),
    ]);
    if (!account) {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Selected account not found');
    }
    if (!category) {
      throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Selected category not found');
    }
    if (category.type !== nextType) {
      throw new HttpError(
        400,
        'CATEGORY_TYPE_MISMATCH',
        `Category "${category.name}" does not match ${nextType}`,
      );
    }

    const nextDue = input.nextDueDate
      ? parseKolkataStartDate(input.nextDueDate)
      : existing.nextDueDate;
    if (Number.isNaN(nextDue.getTime())) {
      throw new HttpError(400, 'INVALID_DATE', 'Invalid nextDueDate');
    }

    const updated = (await this.prisma.recurringRule.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.merchant !== undefined
          ? { merchant: input.merchant?.trim() || null }
          : {}),
        ...(input.amount !== undefined ? { amount: toDecimalInput(input.amount) } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        accountId: nextAccountId,
        categoryId: nextCategoryId,
        ...(input.paymentMethod !== undefined
          ? { paymentMethod: input.paymentMethod }
          : {}),
        ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
        nextDueDate: nextDue,
        ...(input.isPaused !== undefined ? { isPaused: input.isPaused } : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
      },
      include: RULE_INCLUDE,
    })) as RecurringRuleRow;

    return toRuleDto(updated);
  }

  async setPaused(
    userId: string,
    ruleId: string,
    isPaused: boolean,
  ): Promise<RecurringRuleDto> {
    const existing = await this.prisma.recurringRule.findFirst({
      where: { id: ruleId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'RECURRING_RULE_NOT_FOUND', 'Recurring schedule not found');
    }

    const updated = (await this.prisma.recurringRule.update({
      where: { id: existing.id },
      data: { isPaused },
      include: RULE_INCLUDE,
    })) as RecurringRuleRow;

    return toRuleDto(updated);
  }

  async deleteRule(userId: string, ruleId: string): Promise<void> {
    const existing = await this.prisma.recurringRule.findFirst({
      where: { id: ruleId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'RECURRING_RULE_NOT_FOUND', 'Recurring schedule not found');
    }
    await this.prisma.recurringRule.delete({ where: { id: existing.id } });
  }

  async processDueRules(
    userId?: string,
    now: Date = new Date(),
  ): Promise<{ processedCount: number; createdTransactionIds: string[] }> {
    const dueRules = await this.prisma.recurringRule.findMany({
      where: {
        ...(userId ? { userId } : {}),
        isPaused: false,
        nextDueDate: { lte: now },
      },
      orderBy: [{ nextDueDate: 'asc' }],
    });

    const createdTransactionIds: string[] = [];
    let processedCount = 0;

    for (const rule of dueRules) {
      let currentDue = rule.nextDueDate;
      let iterations = 0;

      while (currentDue <= now && iterations < 24) {
        iterations += 1;
        const parts = getKolkataParts(currentDue);
        const externalRef = `recurring:${rule.id}:${parts.isoDate}`;

        const cycleResult = await this.prisma.$transaction(
          async (tx) => {
            const freshRule = await tx.recurringRule.findFirst({
              where: { id: rule.id, isPaused: false },
            });
            if (!freshRule) {
              return { createdId: null, dueIso: parts.isoDate };
            }

            const existingTx = await tx.transaction.findFirst({
              where: { userId: freshRule.userId, externalRef },
            });

            const nextDue = computeNextRecurringDate(currentDue, freshRule.frequency);
            if (existingTx) {
              await tx.recurringRule.update({
                where: { id: freshRule.id },
                data: {
                  lastProcessedDate: currentDue,
                  nextDueDate: nextDue,
                },
              });
              return { createdId: null, dueIso: parts.isoDate };
            }

            const account = await tx.account.findFirst({
              where: { id: freshRule.accountId, userId: freshRule.userId },
            });
            if (!account) {
              return { createdId: null, dueIso: parts.isoDate };
            }

            const amountNum = decimalToNumber(freshRule.amount);
            const createdTx = await tx.transaction.create({
              data: {
                userId: freshRule.userId,
                accountId: freshRule.accountId,
                categoryId: freshRule.categoryId,
                recurringRuleId: freshRule.id,
                title: freshRule.title,
                merchant: freshRule.merchant,
                amount: toDecimalInput(amountNum),
                type: freshRule.type,
                source: 'RECURRING',
                paymentMethod: freshRule.paymentMethod,
                transactionDate: currentDue,
                notes: freshRule.notes,
                externalRef,
              },
              include: TRANSACTION_INCLUDE,
            });

            const deltaPaise =
              freshRule.type === 'INCOME' ? toPaise(amountNum) : -toPaise(amountNum);
            const currentPaise = toPaise(decimalToNumber(account.balance));
            await tx.account.update({
              where: { id: account.id },
              data: { balance: toDecimalInput(fromPaise(currentPaise + deltaPaise)) },
            });

            await tx.recurringRule.update({
              where: { id: freshRule.id },
              data: {
                lastProcessedDate: currentDue,
                nextDueDate: nextDue,
              },
            });

            return {
              createdId: createdTx.id,
              dueIso: parts.isoDate,
              amountNum,
              title: freshRule.title,
              ruleUserId: freshRule.userId,
            };
          },
          { isolationLevel: 'Serializable' },
        );

        if (cycleResult.createdId && cycleResult.ruleUserId) {
          processedCount += 1;
          createdTransactionIds.push(cycleResult.createdId);
          if (this.notificationsService) {
            const prefs = await this.notificationsService.getPreferences(
              cycleResult.ruleUserId,
            );
            if (prefs.recurringReminderEnabled) {
              await this.notificationsService.recordAlert(cycleResult.ruleUserId, {
                eventKey: `recurring:${rule.id}:${cycleResult.dueIso}`,
                type: 'RECURRING_PROCESSED',
                title: 'Recurring Transaction Recorded',
                body: `${cycleResult.title} (${formatINR(cycleResult.amountNum ?? 0)}) was recorded for ${cycleResult.dueIso}.`,
              });
            }
          }
        }

        currentDue = computeNextRecurringDate(currentDue, rule.frequency);
      }
    }

    return { processedCount, createdTransactionIds };
  }

  startScheduler(intervalMs: number): void {
    if (this.schedulerTimer || intervalMs <= 0) return;
    this.schedulerTimer = setInterval(() => {
      void this.processDueRules().catch((err) => {
        console.error('[spendwise-recurring] scheduler error:', err);
      });
    }, intervalMs);
    this.schedulerTimer.unref?.();
  }

  stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }
}
