import {
  fromPaise,
  parseKolkataEndDate,
  parseKolkataStartDate,
  sumMoney,
  toPaise,
  type CategoryType,
  type CreateTransactionInput,
  type CreateTransferInput,
  type PaymentMethod,
  type TransactionDto,
  type TransactionFilterQuery,
  type TransactionListResponse,
  type TransactionSource,
  type TransactionType,
  type UpdateTransactionInput,
} from '@spendwise/shared';
import {
  decimalToNumber,
  toDecimalInput,
  type SpendWisePrismaClient,
  type SpendWiseTransactionClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { recordAudit } from '../audit/audit.service.js';

export interface TransactionRow {
  id: string;
  title: string;
  merchant: string | null;
  amount: Parameters<typeof decimalToNumber>[0];
  type: TransactionType;
  source: TransactionSource;
  paymentMethod: PaymentMethod;
  transactionDate: Date;
  notes: string | null;
  accountId: string;
  transferAccountId: string | null;
  categoryId: string | null;
  recurringRuleId: string | null;
  importBatchId: string | null;
  externalRef: string | null;
  account: {
    id: string;
    name: string;
    type: 'CASH' | 'BANK';
  };
  transferAccount: {
    id: string;
    name: string;
    type: 'CASH' | 'BANK';
  } | null;
  category: {
    id: string;
    name: string;
    type: CategoryType;
    icon: string;
    color: string;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toTransactionDto(row: TransactionRow): TransactionDto {
  return {
    id: row.id,
    title: row.title,
    merchant: row.merchant,
    amount: decimalToNumber(row.amount),
    type: row.type,
    source: row.source,
    paymentMethod: row.paymentMethod,
    transactionDate: row.transactionDate.toISOString(),
    notes: row.notes,
    accountId: row.accountId,
    transferAccountId: row.transferAccountId,
    categoryId: row.categoryId,
    recurringRuleId: row.recurringRuleId,
    importBatchId: row.importBatchId,
    externalRef: row.externalRef,
    account: {
      id: row.account.id,
      name: row.account.name,
      type: row.account.type,
    },
    transferAccount: row.transferAccount
      ? {
          id: row.transferAccount.id,
          name: row.transferAccount.name,
          type: row.transferAccount.type,
        }
      : null,
    category: row.category
      ? {
          id: row.category.id,
          name: row.category.name,
          type: row.category.type,
          icon: row.category.icon,
          color: row.category.color,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const TRANSACTION_INCLUDE = {
  account: { select: { id: true, name: true, type: true } },
  transferAccount: { select: { id: true, name: true, type: true } },
  category: { select: { id: true, name: true, type: true, icon: true, color: true } },
} as const;

async function adjustAccountBalancePaise(
  tx: SpendWiseTransactionClient,
  accountId: string,
  deltaPaise: number,
): Promise<void> {
  if (deltaPaise === 0) {
    return;
  }
  if (deltaPaise > 0) {
    await tx.account.update({
      where: { id: accountId },
      data: { balance: { increment: toDecimalInput(fromPaise(deltaPaise)) } },
    });
    return;
  }
  await tx.account.update({
    where: { id: accountId },
    data: { balance: { decrement: toDecimalInput(fromPaise(-deltaPaise)) } },
  });
}

function getEffectsForTransaction(
  type: TransactionType,
  amountPaise: number,
  accountId: string,
  transferAccountId: string | null,
): Array<{ accountId: string; deltaPaise: number }> {
  if (type === 'INCOME') {
    return [{ accountId, deltaPaise: amountPaise }];
  }
  if (type === 'EXPENSE') {
    return [{ accountId, deltaPaise: -amountPaise }];
  }
  const effects = [{ accountId, deltaPaise: -amountPaise }];
  if (transferAccountId) {
    effects.push({ accountId: transferAccountId, deltaPaise: amountPaise });
  }
  return effects;
}

async function applyNetEffects(
  tx: SpendWiseTransactionClient,
  effects: Array<{ accountId: string; deltaPaise: number }>,
): Promise<void> {
  const netByAccount = new Map<string, number>();
  for (const eff of effects) {
    netByAccount.set(eff.accountId, (netByAccount.get(eff.accountId) ?? 0) + eff.deltaPaise);
  }
  for (const [accountId, deltaPaise] of netByAccount.entries()) {
    await adjustAccountBalancePaise(tx, accountId, deltaPaise);
  }
}

export interface TransactionPostCreateHook {
  onTransactionCreated(
    userId: string,
    transaction: TransactionDto,
  ): Promise<void>;
}

export class TransactionsService {
  private postCreateHook?: TransactionPostCreateHook;

  constructor(private readonly prisma: SpendWisePrismaClient) {}

  setPostCreateHook(hook: TransactionPostCreateHook): void {
    this.postCreateHook = hook;
  }

  async listTransactions(
    userId: string,
    filter: TransactionFilterQuery,
  ): Promise<TransactionListResponse> {
    const startBoundary = filter.startDate ? parseKolkataStartDate(filter.startDate) : undefined;
    const endBoundary = filter.endDate ? parseKolkataEndDate(filter.endDate) : undefined;
    if (startBoundary && endBoundary && startBoundary > endBoundary) {
      throw new HttpError(400, 'INVALID_DATE_RANGE', 'startDate must be before or equal to endDate');
    }
    if (
      filter.minAmount !== undefined &&
      filter.maxAmount !== undefined &&
      filter.minAmount > filter.maxAmount
    ) {
      throw new HttpError(400, 'INVALID_AMOUNT_RANGE', 'minAmount must be less than or equal to maxAmount');
    }

    const search = filter.search?.trim();
    const merchantFilter = filter.merchant?.trim();

    const where = {
      userId,
      ...(filter.type ? { type: filter.type } : {}),
      ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
      ...(filter.paymentMethod ? { paymentMethod: filter.paymentMethod } : {}),
      ...(filter.accountId
        ? {
            OR: [
              { accountId: filter.accountId },
              { transferAccountId: filter.accountId },
            ],
          }
        : {}),
      ...(startBoundary || endBoundary
        ? {
            transactionDate: {
              ...(startBoundary ? { gte: startBoundary } : {}),
              ...(endBoundary ? { lte: endBoundary } : {}),
            },
          }
        : {}),
      ...(filter.minAmount !== undefined || filter.maxAmount !== undefined
        ? {
            amount: {
              ...(filter.minAmount !== undefined ? { gte: toDecimalInput(filter.minAmount) } : {}),
              ...(filter.maxAmount !== undefined ? { lte: toDecimalInput(filter.maxAmount) } : {}),
            },
          }
        : {}),
      ...(merchantFilter
        ? { merchant: { contains: merchantFilter, mode: 'insensitive' as const } }
        : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { title: { contains: search, mode: 'insensitive' as const } },
                  { merchant: { contains: search, mode: 'insensitive' as const } },
                  { notes: { contains: search, mode: 'insensitive' as const } },
                ],
              },
            ],
          }
        : {}),
    };

    const skip = (filter.page - 1) * filter.limit;
    const orderBy =
      filter.sortBy === 'amount'
        ? [{ amount: filter.sortOrder }, { transactionDate: 'desc' as const }]
        : [{ transactionDate: filter.sortOrder }, { createdAt: 'desc' as const }];

    const [totalItems, rows, summaryRows] = await Promise.all([
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.findMany({
        where,
        include: TRANSACTION_INCLUDE,
        orderBy,
        skip,
        take: filter.limit,
      }),
      this.prisma.transaction.findMany({
        where,
        select: { type: true, amount: true },
      }),
    ]);

    const totalIncome = sumMoney(
      summaryRows
        .filter((row) => row.type === 'INCOME')
        .map((row) => decimalToNumber(row.amount)),
    );
    const totalExpense = sumMoney(
      summaryRows
        .filter((row) => row.type === 'EXPENSE')
        .map((row) => decimalToNumber(row.amount)),
    );

    const totalPages = Math.max(1, Math.ceil(totalItems / filter.limit));

    return {
      items: rows.map((row) => toTransactionDto(row as TransactionRow)),
      pagination: {
        page: filter.page,
        limit: filter.limit,
        totalItems,
        totalPages,
        hasNextPage: filter.page < totalPages,
        hasPreviousPage: filter.page > 1,
      },
      summary: {
        totalIncome,
        totalExpense,
      },
    };
  }

  async getTransactionById(userId: string, transactionId: string): Promise<TransactionDto> {
    const row = await this.prisma.transaction.findFirst({
      where: { id: transactionId, userId },
      include: TRANSACTION_INCLUDE,
    });
    if (!row) {
      throw new HttpError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
    }
    return toTransactionDto(row as TransactionRow);
  }

  async createTransaction(
    userId: string,
    input: CreateTransactionInput,
  ): Promise<TransactionDto> {
    const txDate = new Date(input.transactionDate);
    if (Number.isNaN(txDate.getTime())) {
      throw new HttpError(400, 'INVALID_DATE', 'Invalid transactionDate');
    }

    const created = await this.prisma.$transaction(
      async (tx) => {
        if (input.externalRef) {
          const existingByRef = await tx.transaction.findFirst({
            where: { userId, externalRef: input.externalRef },
            include: TRANSACTION_INCLUDE,
          });
          if (existingByRef) {
            return { record: existingByRef, wasDuplicate: true };
          }
        }

        const sourceAccount = await tx.account.findFirst({
          where: { id: input.accountId, userId },
        });
        if (!sourceAccount) {
          throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Selected account not found');
        }

        let resolvedCategoryId: string | null = null;
        let resolvedTransferAccountId: string | null = null;

        if (input.type === 'TRANSFER') {
          if (!input.transferAccountId || input.transferAccountId === input.accountId) {
            throw new HttpError(
              400,
              'INVALID_TRANSFER',
              'Transfer requires a distinct destination account',
            );
          }
          const destAccount = await tx.account.findFirst({
            where: { id: input.transferAccountId, userId },
          });
          if (!destAccount) {
            throw new HttpError(
              404,
              'DESTINATION_ACCOUNT_NOT_FOUND',
              'Destination account not found',
            );
          }
          resolvedTransferAccountId = destAccount.id;
        } else {
          if (!input.categoryId) {
            throw new HttpError(400, 'CATEGORY_REQUIRED', 'Category is required');
          }
          const category = await tx.category.findFirst({
            where: { id: input.categoryId, userId },
          });
          if (!category) {
            throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Selected category not found');
          }
          if (category.type !== input.type) {
            throw new HttpError(
              400,
              'CATEGORY_TYPE_MISMATCH',
              `Category "${category.name}" is for ${category.type.toLowerCase()} transactions`,
            );
          }
          resolvedCategoryId = category.id;
        }

        const record = await tx.transaction.create({
          data: {
            userId,
            accountId: sourceAccount.id,
            transferAccountId: resolvedTransferAccountId,
            categoryId: resolvedCategoryId,
            title: input.title,
            merchant: input.merchant?.trim() || null,
            amount: toDecimalInput(input.amount),
            type: input.type,
            source: input.source ?? 'MANUAL',
            paymentMethod: input.paymentMethod,
            transactionDate: txDate,
            notes: input.notes?.trim() || null,
            externalRef: input.externalRef?.trim() || null,
          },
          include: TRANSACTION_INCLUDE,
        });

        const effects = getEffectsForTransaction(
          input.type,
          toPaise(input.amount),
          sourceAccount.id,
          resolvedTransferAccountId,
        );
        await applyNetEffects(tx, effects);

        if (input.type === 'TRANSFER') {
          await recordAudit(tx, {
            userId,
            action: 'TRANSFER_CREATE',
            entityType: 'Transaction',
            entityId: record.id,
            metadata: {
              fromAccountId: sourceAccount.id,
              toAccountId: resolvedTransferAccountId,
              amount: input.amount,
            },
          });
        }

        return { record, wasDuplicate: false };
      },
      { isolationLevel: 'Serializable' },
    );

    const dto = toTransactionDto(created.record as TransactionRow);
    if (!created.wasDuplicate && this.postCreateHook) {
      await this.postCreateHook.onTransactionCreated(userId, dto);
    }
    return dto;
  }

  async createTransfer(
    userId: string,
    input: CreateTransferInput,
  ): Promise<TransactionDto> {
    return this.createTransaction(userId, {
      title: input.title,
      amount: input.amount,
      type: 'TRANSFER',
      accountId: input.fromAccountId,
      transferAccountId: input.toAccountId,
      paymentMethod: input.paymentMethod,
      transactionDate: input.transactionDate,
      notes: input.notes ?? null,
      source: 'MANUAL',
    });
  }

  async updateTransaction(
    userId: string,
    transactionId: string,
    input: UpdateTransactionInput,
  ): Promise<TransactionDto> {
    const updated = await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.transaction.findFirst({
          where: { id: transactionId, userId },
        });
        if (!existing) {
          throw new HttpError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
        }

        const nextAccountId = input.accountId ?? existing.accountId;
        const nextType = input.type ?? existing.type;
        const nextAmount = input.amount ?? decimalToNumber(existing.amount);
        const nextDate = input.transactionDate
          ? new Date(input.transactionDate)
          : existing.transactionDate;

        if (Number.isNaN(nextDate.getTime())) {
          throw new HttpError(400, 'INVALID_DATE', 'Invalid transactionDate');
        }

        const sourceAccount = await tx.account.findFirst({
          where: { id: nextAccountId, userId },
        });
        if (!sourceAccount) {
          throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Selected account not found');
        }

        let nextTransferAccountId: string | null = null;
        let nextCategoryId: string | null = null;

        if (nextType === 'TRANSFER') {
          nextTransferAccountId =
            input.transferAccountId !== undefined
              ? input.transferAccountId
              : existing.transferAccountId;
          if (!nextTransferAccountId || nextTransferAccountId === nextAccountId) {
            throw new HttpError(
              400,
              'INVALID_TRANSFER',
              'Transfer requires a distinct destination account',
            );
          }
          const destAccount = await tx.account.findFirst({
            where: { id: nextTransferAccountId, userId },
          });
          if (!destAccount) {
            throw new HttpError(
              404,
              'DESTINATION_ACCOUNT_NOT_FOUND',
              'Destination account not found',
            );
          }
        } else {
          nextCategoryId =
            input.categoryId !== undefined ? input.categoryId : existing.categoryId;
          if (!nextCategoryId) {
            throw new HttpError(400, 'CATEGORY_REQUIRED', 'Category is required');
          }
          const category = await tx.category.findFirst({
            where: { id: nextCategoryId, userId },
          });
          if (!category) {
            throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Selected category not found');
          }
          if (category.type !== nextType) {
            throw new HttpError(
              400,
              'CATEGORY_TYPE_MISMATCH',
              `Category "${category.name}" is for ${category.type.toLowerCase()} transactions`,
            );
          }
        }

        const oldReversed = getEffectsForTransaction(
          existing.type,
          toPaise(decimalToNumber(existing.amount)),
          existing.accountId,
          existing.transferAccountId,
        ).map((eff) => ({ accountId: eff.accountId, deltaPaise: -eff.deltaPaise }));

        const newApplied = getEffectsForTransaction(
          nextType,
          toPaise(nextAmount),
          nextAccountId,
          nextTransferAccountId,
        );

        await applyNetEffects(tx, [...oldReversed, ...newApplied]);

        return tx.transaction.update({
          where: { id: existing.id },
          data: {
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.merchant !== undefined
              ? { merchant: input.merchant?.trim() || null }
              : {}),
            ...(input.amount !== undefined ? { amount: toDecimalInput(input.amount) } : {}),
            ...(input.type !== undefined ? { type: input.type } : {}),
            categoryId: nextCategoryId,
            transferAccountId: nextTransferAccountId,
            ...(input.accountId !== undefined ? { accountId: nextAccountId } : {}),
            ...(input.paymentMethod !== undefined
              ? { paymentMethod: input.paymentMethod }
              : {}),
            ...(input.transactionDate !== undefined ? { transactionDate: nextDate } : {}),
            ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
          },
          include: TRANSACTION_INCLUDE,
        });
      },
      { isolationLevel: 'Serializable' },
    );

    return toTransactionDto(updated as TransactionRow);
  }

  async deleteTransaction(userId: string, transactionId: string): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.transaction.findFirst({
          where: { id: transactionId, userId },
        });
        if (!existing) {
          throw new HttpError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
        }

        const deleteResult = await tx.transaction.deleteMany({
          where: { id: existing.id, userId },
        });
        if (deleteResult.count !== 1) {
          throw new HttpError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
        }

        const reversed = getEffectsForTransaction(
          existing.type,
          toPaise(decimalToNumber(existing.amount)),
          existing.accountId,
          existing.transferAccountId,
        ).map((eff) => ({ accountId: eff.accountId, deltaPaise: -eff.deltaPaise }));

        await applyNetEffects(tx, reversed);
      },
      { isolationLevel: 'Serializable' },
    );
  }
}
