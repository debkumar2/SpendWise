import type { UpiParsedDraft } from '@spendwise/shared';
import { NativeEventEmitter, NativeModules } from 'react-native';

interface SpendWiseUpiNative {
  isNotificationAccessGranted(): Promise<boolean>;
  openNotificationAccessSettings(): Promise<boolean>;
  isDetectionEnabled(): Promise<boolean>;
  setDetectionEnabled(enabled: boolean): Promise<boolean>;
  isAutoRecordEnabled(): Promise<boolean>;
  setAutoRecordEnabled(enabled: boolean): Promise<boolean>;
  getPendingDrafts(): Promise<string>;
  dismissDraft(id: string): Promise<boolean>;
  clearDrafts(): Promise<boolean>;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
}

const nativeUpi = NativeModules.SpendWiseUpi as SpendWiseUpiNative | undefined;

let memoryEnabled = false;
let memoryAutoRecord = true;
let memoryDrafts: UpiParsedDraft[] = [];

export const upiBridge = {
  isSupported(): boolean {
    return Boolean(nativeUpi);
  },

  async isNotificationAccessGranted(): Promise<boolean> {
    if (!nativeUpi) return false;
    return nativeUpi.isNotificationAccessGranted();
  },

  async openNotificationAccessSettings(): Promise<void> {
    if (nativeUpi) {
      await nativeUpi.openNotificationAccessSettings();
    }
  },

  async isDetectionEnabled(): Promise<boolean> {
    if (!nativeUpi) return memoryEnabled;
    return nativeUpi.isDetectionEnabled();
  },

  async setDetectionEnabled(enabled: boolean): Promise<boolean> {
    if (!nativeUpi) {
      memoryEnabled = enabled;
      return enabled;
    }
    return nativeUpi.setDetectionEnabled(enabled);
  },

  async isAutoRecordEnabled(): Promise<boolean> {
    if (!nativeUpi) return memoryAutoRecord;
    return nativeUpi.isAutoRecordEnabled();
  },

  async setAutoRecordEnabled(enabled: boolean): Promise<boolean> {
    if (!nativeUpi) {
      memoryAutoRecord = enabled;
      return enabled;
    }
    return nativeUpi.setAutoRecordEnabled(enabled);
  },

  async getPendingDrafts(): Promise<UpiParsedDraft[]> {
    if (!nativeUpi) return [...memoryDrafts];
    const raw = await nativeUpi.getPendingDrafts();
    return raw ? (JSON.parse(raw) as UpiParsedDraft[]) : [];
  },

  async dismissDraft(id: string): Promise<void> {
    if (!nativeUpi) {
      memoryDrafts = memoryDrafts.filter((d) => d.id !== id);
      return;
    }
    await nativeUpi.dismissDraft(id);
  },

  async clearDrafts(): Promise<void> {
    if (!nativeUpi) {
      memoryDrafts = [];
      return;
    }
    await nativeUpi.clearDrafts();
  },

  subscribeDraftDetected(onDraft: (draft: UpiParsedDraft) => void): () => void {
    if (!nativeUpi) {
      return () => undefined;
    }
    const emitter = new NativeEventEmitter(
      nativeUpi as unknown as ConstructorParameters<typeof NativeEventEmitter>[0],
    );
    const sub = emitter.addListener(
      'SpendWiseUpiDraftDetected',
      (event: unknown) => {
        onDraft(event as UpiParsedDraft);
      },
    );
    return () => {
      sub.remove();
    };
  },
};
