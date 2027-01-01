import { PrismaPg } from '@prisma/adapter-pg';
import { roundMoney } from '@spendwise/shared';
import { Pool } from 'pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type SpendWisePrismaClient = PrismaClient;
export type SpendWiseTransactionClient = Prisma.TransactionClient;

export interface DatabaseConnection {
  prisma: SpendWisePrismaClient;
  pool: Pool;
  disconnect: () => Promise<void>;
}

export function createDatabaseConnection(databaseUrl: string): DatabaseConnection {
  const pool = new Pool({
    connectionString: databaseUrl,
  });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  return {
    prisma,
    pool,
    disconnect: async () => {
      await prisma.$disconnect();
      await pool.end();
    },
  };
}

export function decimalToNumber(value: Prisma.Decimal | number | string): number {
  if (typeof value === 'number') {
    return roundMoney(value);
  }
  return roundMoney(Number(value.toString()));
}

export function toDecimalInput(amount: number): Prisma.Decimal {
  return new Prisma.Decimal(roundMoney(amount).toFixed(2));
}

export function getPrismaErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  return undefined;
}
