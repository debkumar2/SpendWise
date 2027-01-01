import crypto from 'node:crypto';
import {
  fromPaise,
  TIMEZONE_KOLKATA,
  toPaise,
  type BackupPayload,
  type RestoreBackupInput,
  type RestoreResult,
} from '@spendwise/shared';
import {
  decimalToNumber,
  toDecimalInput,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { recordAudit } from '../audit/audit.service.js';

function computeBackupChecksum(
  payload: Omit<BackupPayload, 'checksum'>,
): string {
  const canonical = JSON.stringify({
    schemaVersion: payload.schemaVersion,
    user: payload.user,
    accounts: payload.accounts,
    categories: payload.categories,
    budgets: payload.budgets,
    recurringRules: payload.recurringRules,
    transactions: payload.transactions,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export class BackupService {
  constructor(private readonly prisma: SpendWisePrismaClient) {}

  async exportBackup(userId: string): Promise<BackupPayload> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new HttpError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const [accounts, categories, budgets, recurringRules, transactions] =
      await Promise.all([
        this.prisma.account.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }] }),
        this.prisma.category.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }] }),
        this.prisma.budget.findMany({ where: { userId }, orderBy: [{ year: 'asc' }, { month: 'asc' }] }),
        this.prisma.recurringRule.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }] }),
        this.prisma.transaction.findMany({ where: { userId }, orderBy: [{ transactionDate: 'asc' }, { createdAt: 'asc' }] }),
      ]);

    const bodyWithoutChecksum: Omit<BackupPayload, 'checksum'> = {
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      timezone: TIMEZONE_KOLKATA,
      user: {
        name: user.name,
        email: user.email,
        currency: user.currency,
      },
      accounts: accounts.map((acc) => ({
        id: acc.id,
        name: acc.name,
        type: acc.type,
        balance: decimalToNumber(acc.balance),
        institution: acc.institution,
      })),
      categories: categories.map((cat) => ({
        id: cat.id,
        name: cat.name,
        type: cat.type,
        icon: cat.icon,
        color: cat.color,
        isDefault: cat.isDefault,
      })),
      budgets: budgets.map((b) => ({
        id: b.id,
        categoryId: b.categoryId,
        periodType: b.periodType,
        periodKey: b.periodKey,
        month: b.month,
        year: b.year,
        amount: decimalToNumber(b.amount),
        rolloverEnabled: b.rolloverEnabled,
      })),
      recurringRules: recurringRules.map((rule) => ({
        id: rule.id,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        title: rule.title,
        merchant: rule.merchant,
        amount: decimalToNumber(rule.amount),
        type: rule.type,
        paymentMethod: rule.paymentMethod,
        frequency: rule.frequency,
        startDate: rule.startDate.toISOString(),
        nextDueDate: rule.nextDueDate.toISOString(),
        lastProcessedDate: rule.lastProcessedDate
          ? rule.lastProcessedDate.toISOString()
          : null,
        isPaused: rule.isPaused,
        notes: rule.notes,
      })),
      transactions: transactions.map((tx) => ({
        id: tx.id,
        accountId: tx.accountId,
        transferAccountId: tx.transferAccountId,
        categoryId: tx.categoryId,
        title: tx.title,
        merchant: tx.merchant,
        amount: decimalToNumber(tx.amount),
        type: tx.type,
        source: tx.source,
        paymentMethod: tx.paymentMethod,
        transactionDate: tx.transactionDate.toISOString(),
        notes: tx.notes,
        externalRef: tx.externalRef,
      })),
    };

    return {
      ...bodyWithoutChecksum,
      checksum: computeBackupChecksum(bodyWithoutChecksum),
    };
  }

  async restoreBackup(
    userId: string,
    input: RestoreBackupInput,
  ): Promise<RestoreResult> {
    const { backup, mode, confirmOverwrite } = input;
    const expectedChecksum = computeBackupChecksum({
      schemaVersion: backup.schemaVersion,
      exportedAt: backup.exportedAt,
      timezone: backup.timezone,
      user: backup.user,
      accounts: backup.accounts.map((acc) => ({
        id: acc.id,
        name: acc.name,
        type: acc.type,
        balance: acc.balance,
        institution: acc.institution ?? null,
      })),
      categories: backup.categories,
      budgets: backup.budgets,
      recurringRules: backup.recurringRules.map((rule) => ({
        id: rule.id,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        title: rule.title,
        merchant: rule.merchant ?? null,
        amount: rule.amount,
        type: rule.type,
        paymentMethod: rule.paymentMethod,
        frequency: rule.frequency,
        startDate: rule.startDate,
        nextDueDate: rule.nextDueDate,
        lastProcessedDate: rule.lastProcessedDate ?? null,
        isPaused: rule.isPaused,
        notes: rule.notes ?? null,
      })),
      transactions: backup.transactions.map((tx) => ({
        id: tx.id,
        accountId: tx.accountId,
        transferAccountId: tx.transferAccountId ?? null,
        categoryId: tx.categoryId ?? null,
        title: tx.title,
        merchant: tx.merchant ?? null,
        amount: tx.amount,
        type: tx.type,
        source: tx.source,
        paymentMethod: tx.paymentMethod,
        transactionDate: tx.transactionDate,
        notes: tx.notes ?? null,
        externalRef: tx.externalRef ?? null,
      })),
    });
    if (expectedChecksum !== backup.checksum) {
      throw new HttpError(
        400,
        'INVALID_BACKUP_CHECKSUM',
        'Backup checksum verification failed. File may be corrupted or modified.',
      );
    }

    if (mode === 'REPLACE' && !confirmOverwrite) {
      throw new HttpError(
        400,
        'CONFIRMATION_REQUIRED',
        'Replacing existing data requires explicit user confirmation.',
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        if (mode === 'REPLACE') {
          await tx.transaction.deleteMany({ where: { userId } });
          await tx.recurringRule.deleteMany({ where: { userId } });
          await tx.importBatch.deleteMany({ where: { userId } });
          await tx.budget.deleteMany({ where: { userId } });
          await tx.category.deleteMany({ where: { userId } });
          await tx.account.deleteMany({ where: { userId } });
        }

        const existingAccounts = await tx.account.findMany({ where: { userId } });
        const existingCategories = await tx.category.findMany({ where: { userId } });
        const existingBudgets = await tx.budget.findMany({ where: { userId } });
        const existingTxRefs = new Set(
          (
            await tx.transaction.findMany({
              where: { userId },
              select: { externalRef: true },
            })
          )
            .map((t) => t.externalRef)
            .filter((r): r is string => Boolean(r)),
        );

        const accountIdMap = new Map<string, string>();
        const accountNameMap = new Map(
          existingAccounts.map((a) => [a.name.toLowerCase(), a]),
        );
        let accountsRestored = 0;

        // Precompute transaction net effects per backup account for MERGE opening balance
        const backupTxDeltaPaiseByOldAcc = new Map<string, number>();
        for (const t of backup.transactions) {
          const paise = toPaise(t.amount);
          if (t.type === 'INCOME') {
            backupTxDeltaPaiseByOldAcc.set(
              t.accountId,
              (backupTxDeltaPaiseByOldAcc.get(t.accountId) ?? 0) + paise,
            );
          } else if (t.type === 'EXPENSE') {
            backupTxDeltaPaiseByOldAcc.set(
              t.accountId,
              (backupTxDeltaPaiseByOldAcc.get(t.accountId) ?? 0) - paise,
            );
          } else if (t.type === 'TRANSFER') {
            backupTxDeltaPaiseByOldAcc.set(
              t.accountId,
              (backupTxDeltaPaiseByOldAcc.get(t.accountId) ?? 0) - paise,
            );
            if (t.transferAccountId) {
              backupTxDeltaPaiseByOldAcc.set(
                t.transferAccountId,
                (backupTxDeltaPaiseByOldAcc.get(t.transferAccountId) ?? 0) + paise,
              );
            }
          }
        }

        for (const acc of backup.accounts) {
          const existing = accountNameMap.get(acc.name.toLowerCase());
          if (existing) {
            accountIdMap.set(acc.id, existing.id);
          } else {
            const initialBalance =
              mode === 'REPLACE'
                ? acc.balance
                : fromPaise(
                    toPaise(acc.balance) - (backupTxDeltaPaiseByOldAcc.get(acc.id) ?? 0),
                  );
            const created = await tx.account.create({
              data: {
                userId,
                name: acc.name,
                type: acc.type,
                balance: toDecimalInput(initialBalance),
                institution: acc.institution ?? null,
              },
            });
            accountIdMap.set(acc.id, created.id);
            accountsRestored += 1;
          }
        }

        const categoryIdMap = new Map<string, string>();
        const categoryKeyMap = new Map(
          existingCategories.map((c) => [`${c.type}:${c.name.toLowerCase()}`, c]),
        );
        let categoriesRestored = 0;

        for (const cat of backup.categories) {
          const key = `${cat.type}:${cat.name.toLowerCase()}`;
          const existing = categoryKeyMap.get(key);
          if (existing) {
            categoryIdMap.set(cat.id, existing.id);
          } else {
            const created = await tx.category.create({
              data: {
                userId,
                name: cat.name,
                type: cat.type,
                icon: cat.icon,
                color: cat.color,
                isDefault: cat.isDefault,
              },
            });
            categoryIdMap.set(cat.id, created.id);
            categoriesRestored += 1;
          }
        }

        const existingBudgetKeys = new Set(
          existingBudgets.map((b) => `${b.periodType}:${b.periodKey}:${b.scopeKey}`),
        );
        let budgetsRestored = 0;
        for (const b of backup.budgets) {
          const mappedCategoryId = b.categoryId
            ? (categoryIdMap.get(b.categoryId) ?? null)
            : null;
          const scopeKey = mappedCategoryId ?? 'OVERALL';
          const composite = `${b.periodType}:${b.periodKey}:${scopeKey}`;
          if (existingBudgetKeys.has(composite)) continue;
          existingBudgetKeys.add(composite);
          await tx.budget.create({
            data: {
              userId,
              categoryId: mappedCategoryId,
              scopeKey,
              periodType: b.periodType,
              periodKey: b.periodKey,
              month: b.month,
              year: b.year,
              amount: toDecimalInput(b.amount),
              rolloverEnabled: b.rolloverEnabled,
            },
          });
          budgetsRestored += 1;
        }

        let recurringRestored = 0;
        const existingRules = await tx.recurringRule.findMany({
          where: { userId },
          select: { title: true, startDate: true, frequency: true },
        });
        const existingRuleKeys = new Set(
          existingRules.map(
            (r) => `${r.title.toLowerCase()}|${r.frequency}|${r.startDate.toISOString()}`,
          ),
        );
        for (const rule of backup.recurringRules) {
          const mappedAcc = accountIdMap.get(rule.accountId);
          const mappedCat = categoryIdMap.get(rule.categoryId);
          if (!mappedAcc || !mappedCat) continue;
          const ruleKey = `${rule.title.toLowerCase()}|${rule.frequency}|${new Date(rule.startDate).toISOString()}`;
          if (existingRuleKeys.has(ruleKey)) continue;
          existingRuleKeys.add(ruleKey);
          await tx.recurringRule.create({
            data: {
              userId,
              accountId: mappedAcc,
              categoryId: mappedCat,
              title: rule.title,
              merchant: rule.merchant ?? null,
              amount: toDecimalInput(rule.amount),
              type: rule.type,
              paymentMethod: rule.paymentMethod,
              frequency: rule.frequency,
              startDate: new Date(rule.startDate),
              nextDueDate: new Date(rule.nextDueDate),
              lastProcessedDate: rule.lastProcessedDate
                ? new Date(rule.lastProcessedDate)
                : null,
              isPaused: rule.isPaused,
              notes: rule.notes ?? null,
            },
          });
          recurringRestored += 1;
        }

        let transactionsRestored = 0;
        let transactionsSkipped = 0;
        const balanceDeltaByAccId = new Map<string, number>();

        for (const item of backup.transactions) {
          const mappedAcc = accountIdMap.get(item.accountId);
          if (!mappedAcc) {
            transactionsSkipped += 1;
            continue;
          }
          const mappedTransferAcc = item.transferAccountId
            ? (accountIdMap.get(item.transferAccountId) ?? null)
            : null;
          const mappedCategory = item.categoryId
            ? (categoryIdMap.get(item.categoryId) ?? null)
            : null;
          const externalRef = item.externalRef?.trim() || `backup:${item.id}`;
          if (existingTxRefs.has(externalRef)) {
            transactionsSkipped += 1;
            continue;
          }
          existingTxRefs.add(externalRef);

          await tx.transaction.create({
            data: {
              userId,
              accountId: mappedAcc,
              transferAccountId: mappedTransferAcc,
              categoryId: mappedCategory,
              title: item.title,
              merchant: item.merchant ?? null,
              amount: toDecimalInput(item.amount),
              type: item.type,
              source: item.source,
              paymentMethod: item.paymentMethod,
              transactionDate: new Date(item.transactionDate),
              notes: item.notes ?? null,
              externalRef,
            },
          });
          transactionsRestored += 1;

          if (mode === 'MERGE') {
            const paise = toPaise(item.amount);
            if (item.type === 'INCOME') {
              balanceDeltaByAccId.set(
                mappedAcc,
                (balanceDeltaByAccId.get(mappedAcc) ?? 0) + paise,
              );
            } else if (item.type === 'EXPENSE') {
              balanceDeltaByAccId.set(
                mappedAcc,
                (balanceDeltaByAccId.get(mappedAcc) ?? 0) - paise,
              );
            } else if (item.type === 'TRANSFER' && mappedTransferAcc) {
              balanceDeltaByAccId.set(
                mappedAcc,
                (balanceDeltaByAccId.get(mappedAcc) ?? 0) - paise,
              );
              balanceDeltaByAccId.set(
                mappedTransferAcc,
                (balanceDeltaByAccId.get(mappedTransferAcc) ?? 0) + paise,
              );
            }
          }
        }

        if (mode === 'MERGE') {
          for (const [accId, deltaPaise] of balanceDeltaByAccId.entries()) {
            if (deltaPaise === 0) continue;
            const acc = await tx.account.findFirst({ where: { id: accId, userId } });
            if (!acc) continue;
            const currentPaise = toPaise(decimalToNumber(acc.balance));
            await tx.account.update({
              where: { id: acc.id },
              data: { balance: toDecimalInput(fromPaise(currentPaise + deltaPaise)) },
            });
          }
        }

        await recordAudit(tx, {
          userId,
          action: 'BACKUP_RESTORE',
          entityType: 'Backup',
          entityId: null,
          metadata: {
            mode,
            accountsRestored,
            categoriesRestored,
            transactionsRestored,
            transactionsSkipped,
          },
        });

        return {
          mode,
          accountsRestored,
          categoriesRestored,
          transactionsRestored,
          transactionsSkipped,
          budgetsRestored,
          recurringRestored,
        };
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
