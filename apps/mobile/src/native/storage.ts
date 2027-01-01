import { NativeModules } from 'react-native';

export interface OfflineMutationRecord {
  id: string;
  action: 'CREATE_TRANSACTION';
  payloadJson: string;
  status: 'PENDING' | 'FAILED';
  errorMessage: string | null;
  createdAt: number;
}

interface SpendWiseStorageNative {
  enqueueOfflineMutation(
    id: string,
    action: string,
    payloadJson: string,
    createdAtMs: number,
  ): Promise<boolean>;
  getOfflineQueue(): Promise<string>;
  markOfflineMutationSynced(id: string): Promise<boolean>;
  markOfflineMutationFailed(id: string, errorMessage: string): Promise<boolean>;
  clearOfflineQueue(): Promise<boolean>;
  setCachedSnapshot(key: string, jsonValue: string): Promise<boolean>;
  getCachedSnapshot(key: string): Promise<string | null>;
  clearAllLocalData(): Promise<boolean>;
}

const nativeStorage = NativeModules.SpendWiseStorage as
  | SpendWiseStorageNative
  | undefined;

const memoryQueue = new Map<string, OfflineMutationRecord>();
const memorySnapshots = new Map<string, string>();

export const localStorageBridge = {
  isNativeAvailable(): boolean {
    return Boolean(nativeStorage);
  },

  async enqueueOfflineMutation(
    id: string,
    action: 'CREATE_TRANSACTION',
    payloadJson: string,
    createdAtMs: number = Date.now(),
  ): Promise<void> {
    if (nativeStorage) {
      await nativeStorage.enqueueOfflineMutation(id, action, payloadJson, createdAtMs);
      return;
    }
    memoryQueue.set(id, {
      id,
      action,
      payloadJson,
      status: 'PENDING',
      errorMessage: null,
      createdAt: createdAtMs,
    });
  },

  async getOfflineQueue(): Promise<OfflineMutationRecord[]> {
    if (nativeStorage) {
      const raw = await nativeStorage.getOfflineQueue();
      return raw ? (JSON.parse(raw) as OfflineMutationRecord[]) : [];
    }
    return Array.from(memoryQueue.values()).sort((a, b) => a.createdAt - b.createdAt);
  },

  async markOfflineMutationSynced(id: string): Promise<void> {
    if (nativeStorage) {
      await nativeStorage.markOfflineMutationSynced(id);
      return;
    }
    memoryQueue.delete(id);
  },

  async markOfflineMutationFailed(id: string, errorMessage: string): Promise<void> {
    if (nativeStorage) {
      await nativeStorage.markOfflineMutationFailed(id, errorMessage);
      return;
    }
    const existing = memoryQueue.get(id);
    if (existing) {
      memoryQueue.set(id, {
        ...existing,
        status: 'FAILED',
        errorMessage,
      });
    }
  },

  async clearOfflineQueue(): Promise<void> {
    if (nativeStorage) {
      await nativeStorage.clearOfflineQueue();
      return;
    }
    memoryQueue.clear();
  },

  async setCachedSnapshot(key: string, data: unknown): Promise<void> {
    const serialized = JSON.stringify(data);
    if (nativeStorage) {
      await nativeStorage.setCachedSnapshot(key, serialized);
      return;
    }
    memorySnapshots.set(key, serialized);
  },

  async getCachedSnapshot<T>(key: string): Promise<T | null> {
    const raw = nativeStorage
      ? await nativeStorage.getCachedSnapshot(key)
      : (memorySnapshots.get(key) ?? null);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  async clearAllLocalData(): Promise<void> {
    if (nativeStorage) {
      await nativeStorage.clearAllLocalData();
      return;
    }
    memoryQueue.clear();
    memorySnapshots.clear();
  },
};
