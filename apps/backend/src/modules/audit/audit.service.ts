import type { SpendWisePrismaClient, SpendWiseTransactionClient } from '../../db/prisma.js';

export interface AuditEntryInput {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export async function recordAudit(
  db: SpendWisePrismaClient | SpendWiseTransactionClient,
  entry: AuditEntryInput,
): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata ? JSON.stringify(entry.metadata) : null,
    },
  });
}
