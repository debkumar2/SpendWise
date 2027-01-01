import type { QueryClient } from '@tanstack/react-query';
import type { SyncMutationItem } from '@spendwise/shared';
import { syncApi } from '../api/phase3Endpoints';
import { invalidateFinanceQueries } from '../api/queryKeys';
import { localStorageBridge, type OfflineMutationRecord } from '../native/storage';

export interface OfflineSyncSummary {
  applied: number;
  skippedDuplicates: number;
  conflicts: number;
  errors: number;
  pendingRemaining: number;
}

export async function enqueueOfflineTransaction(
  payload: SyncMutationItem['payload'],
): Promise<string> {
  const clientMutationId = `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await localStorageBridge.enqueueOfflineMutation(
    clientMutationId,
    'CREATE_TRANSACTION',
    JSON.stringify(payload),
    Date.now(),
  );
  return clientMutationId;
}

export async function getOfflineQueueItems(): Promise<OfflineMutationRecord[]> {
  return localStorageBridge.getOfflineQueue();
}

export async function syncOfflineQueueNow(
  queryClient?: QueryClient,
): Promise<OfflineSyncSummary> {
  const items = await localStorageBridge.getOfflineQueue();
  if (items.length === 0) {
    return {
      applied: 0,
      skippedDuplicates: 0,
      conflicts: 0,
      errors: 0,
      pendingRemaining: 0,
    };
  }

  const mutations = items.map((item) => {
    const payload = JSON.parse(item.payloadJson) as SyncMutationItem['payload'];
    return {
      clientMutationId: item.id,
      action: item.action,
      payload: {
        ...payload,
        source: payload.source ?? ('MANUAL' as const),
      },
    };
  });

  try {
    const response = await syncApi.batch({ mutations });
    let applied = 0;
    let skippedDuplicates = 0;
    let conflicts = 0;
    let errors = 0;

    for (const res of response.results) {
      if (res.status === 'APPLIED') {
        applied += 1;
        await localStorageBridge.markOfflineMutationSynced(res.clientMutationId);
      } else if (res.status === 'DUPLICATE_SKIPPED') {
        skippedDuplicates += 1;
        await localStorageBridge.markOfflineMutationSynced(res.clientMutationId);
      } else if (res.status === 'CONFLICT') {
        conflicts += 1;
        await localStorageBridge.markOfflineMutationFailed(
          res.clientMutationId,
          res.message ?? 'Sync conflict on server',
        );
      } else {
        errors += 1;
        await localStorageBridge.markOfflineMutationFailed(
          res.clientMutationId,
          res.message ?? 'Transient sync error',
        );
      }
    }

    if (queryClient && (applied > 0 || skippedDuplicates > 0)) {
      await invalidateFinanceQueries(queryClient);
    }

    const remaining = await localStorageBridge.getOfflineQueue();
    return {
      applied,
      skippedDuplicates,
      conflicts,
      errors,
      pendingRemaining: remaining.length,
    };
  } catch {
    return {
      applied: 0,
      skippedDuplicates: 0,
      conflicts: 0,
      errors: items.length,
      pendingRemaining: items.length,
    };
  }
}

export async function dismissOfflineQueueItem(id: string): Promise<void> {
  await localStorageBridge.markOfflineMutationSynced(id);
}
