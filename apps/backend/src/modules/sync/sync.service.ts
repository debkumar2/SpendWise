import type {
  SyncBatchInput,
  SyncBatchItemResult,
  SyncBatchResponse,
} from '@spendwise/shared';
import type { SpendWisePrismaClient } from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';
import {
  toTransactionDto,
  TRANSACTION_INCLUDE,
  type TransactionRow,
  type TransactionsService,
} from '../transactions/transactions.service.js';

export class SyncService {
  constructor(
    private readonly prisma: SpendWisePrismaClient,
    private readonly transactionsService: TransactionsService,
  ) {}

  async processBatch(
    userId: string,
    input: SyncBatchInput,
  ): Promise<SyncBatchResponse> {
    const results: SyncBatchItemResult[] = [];

    for (const mutation of input.mutations) {
      const externalRef =
        mutation.payload.externalRef?.trim() ||
        `offline:${mutation.clientMutationId}`;

      try {
        const existing = await this.prisma.transaction.findFirst({
          where: { userId, externalRef },
          include: TRANSACTION_INCLUDE,
        });
        if (existing) {
          results.push({
            clientMutationId: mutation.clientMutationId,
            status: 'DUPLICATE_SKIPPED',
            transaction: toTransactionDto(existing as TransactionRow),
            message: 'Transaction already synced previously.',
          });
          continue;
        }

        const created = await this.transactionsService.createTransaction(userId, {
          title: mutation.payload.title,
          merchant: mutation.payload.merchant ?? null,
          amount: mutation.payload.amount,
          type: mutation.payload.type,
          categoryId: mutation.payload.categoryId ?? null,
          accountId: mutation.payload.accountId,
          transferAccountId: mutation.payload.transferAccountId ?? null,
          paymentMethod: mutation.payload.paymentMethod,
          transactionDate: mutation.payload.transactionDate,
          notes: mutation.payload.notes ?? null,
          source: mutation.payload.source ?? 'MANUAL',
          externalRef,
        });

        results.push({
          clientMutationId: mutation.clientMutationId,
          status: 'APPLIED',
          transaction: created,
        });
      } catch (error) {
        if (error instanceof HttpError) {
          results.push({
            clientMutationId: mutation.clientMutationId,
            status: error.statusCode >= 400 && error.statusCode < 500 ? 'CONFLICT' : 'ERROR',
            message: error.message,
          });
        } else {
          results.push({
            clientMutationId: mutation.clientMutationId,
            status: 'ERROR',
            message: error instanceof Error ? error.message : 'Sync failed',
          });
        }
      }
    }

    return { results };
  }
}
