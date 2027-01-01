import {
  sumMoney,
  type AccountDto,
  type AccountsListResponse,
  type CreateAccountInput,
  type UpdateAccountInput,
} from '@spendwise/shared';
import {
  decimalToNumber,
  toDecimalInput,
  type SpendWisePrismaClient,
} from '../../db/prisma.js';
import { HttpError } from '../../middleware/errorHandler.js';

function toAccountDto(
  account: {
    id: string;
    name: string;
    type: 'CASH' | 'BANK';
    balance: Parameters<typeof decimalToNumber>[0];
    institution: string | null;
    createdAt: Date;
    updatedAt: Date;
    _count?: { transactions: number };
  },
): AccountDto {
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    balance: decimalToNumber(account.balance),
    institution: account.institution,
    transactionCount: account._count?.transactions,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export class AccountsService {
  constructor(private readonly prisma: SpendWisePrismaClient) {}

  async listAccounts(userId: string): Promise<AccountsListResponse> {
    const accounts = await this.prisma.account.findMany({
      where: { userId },
      include: { _count: { select: { transactions: true } } },
      orderBy: { createdAt: 'asc' },
    });

    const items = accounts.map(toAccountDto);
    const totalAvailableBalance = sumMoney(items.map((account) => account.balance));

    return {
      items,
      totalAvailableBalance,
    };
  }

  async createAccount(userId: string, input: CreateAccountInput): Promise<AccountDto> {
    const existing = await this.prisma.account.findFirst({
      where: { userId, name: input.name },
    });
    if (existing) {
      throw new HttpError(409, 'ACCOUNT_EXISTS', 'An account with this name already exists');
    }

    const created = await this.prisma.account.create({
      data: {
        userId,
        name: input.name,
        type: input.type,
        balance: toDecimalInput(input.balance),
        institution: input.institution?.trim() || null,
      },
      include: { _count: { select: { transactions: true } } },
    });

    return toAccountDto(created);
  }

  async getAccountById(userId: string, accountId: string): Promise<AccountDto> {
    const account = await this.prisma.account.findFirst({
      where: { id: accountId, userId },
      include: { _count: { select: { transactions: true } } },
    });
    if (!account) {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Account not found');
    }
    return toAccountDto(account);
  }

  async updateAccount(
    userId: string,
    accountId: string,
    input: UpdateAccountInput,
  ): Promise<AccountDto> {
    const existing = await this.prisma.account.findFirst({
      where: { id: accountId, userId },
    });
    if (!existing) {
      throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Account not found');
    }

    if (input.name && input.name !== existing.name) {
      const duplicate = await this.prisma.account.findFirst({
        where: { userId, name: input.name },
      });
      if (duplicate) {
        throw new HttpError(409, 'ACCOUNT_EXISTS', 'An account with this name already exists');
      }
    }

    const updated = await this.prisma.account.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.balance !== undefined ? { balance: toDecimalInput(input.balance) } : {}),
        ...(input.institution !== undefined
          ? { institution: input.institution?.trim() || null }
          : {}),
      },
      include: { _count: { select: { transactions: true } } },
    });

    return toAccountDto(updated);
  }

  async deleteAccount(userId: string, accountId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.account.findFirst({
        where: { id: accountId, userId },
      });
      if (!existing) {
        throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Account not found');
      }

      const txCount = await tx.transaction.count({
        where: { accountId: existing.id, userId },
      });
      if (txCount > 0) {
        throw new HttpError(
          409,
          'ACCOUNT_HAS_TRANSACTIONS',
          'Cannot delete an account with existing transactions. Delete or move its transactions first.',
        );
      }

      await tx.account.delete({ where: { id: existing.id } });
    });
  }
}
