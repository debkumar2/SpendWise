import type {
  AccountDto,
  CategoryDto,
  PaymentMethod,
  UpiParsedDraft,
} from '@spendwise/shared';
import type { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '../api/client';
import { accountsApi, categoriesApi, transactionsApi } from '../api/endpoints';
import { invalidateFinanceQueries } from '../api/queryKeys';
import { upiBridge } from '../native/upi';
import { useAuthStore } from '../state/authStore';

export interface AutoRecordSummary {
  recorded: number;
  skippedOrPending: number;
}

const SMS_AND_BANK_PACKAGES = new Set([
  'com.google.android.apps.messaging',
  'com.android.mms',
  'com.android.messaging',
  'com.samsung.android.messaging',
  'com.oneplus.mms',
  'com.oplus.mms',
  'com.miui.sms',
  'com.sbi.lotusintouch',
  'com.snapwork.hdfc',
  'com.csam.icici.bank.imobile',
  'com.axis.mobile',
  'com.kotak.bank.app',
]);

let activeAutoProcess: Promise<AutoRecordSummary> | null = null;

export function inferPaymentMethodFromDraft(draft: UpiParsedDraft): PaymentMethod {
  if (SMS_AND_BANK_PACKAGES.has(draft.appPackage)) {
    return 'BANK_TRANSFER';
  }
  return 'UPI';
}

export async function ensureTargetAccountForAutoRecord(): Promise<AccountDto> {
  const existing = (await accountsApi.list()).items;
  const preferredBank = existing.find((a) => a.type === 'BANK') ?? existing[0];
  if (preferredBank) {
    return preferredBank;
  }

  const created = await accountsApi.create({
    name: 'Primary Bank Account',
    type: 'BANK',
    balance: 0,
  });
  return created.account;
}

function resolveCategoryForDraft(
  categories: CategoryDto[],
  draft: UpiParsedDraft,
): CategoryDto | undefined {
  const byType = categories.filter((c) => c.type === draft.type);
  return (
    byType.find(
      (c) => c.name.toLowerCase() === draft.suggestedCategoryName.toLowerCase(),
    ) ?? byType[0]
  );
}

async function runAutoRecordPass(queryClient?: QueryClient): Promise<AutoRecordSummary> {
  if (!useAuthStore.getState().token) {
    return { recorded: 0, skippedOrPending: 0 };
  }

  const [detectionEnabled, autoRecordEnabled] = await Promise.all([
    upiBridge.isDetectionEnabled(),
    upiBridge.isAutoRecordEnabled(),
  ]);

  if (!detectionEnabled || !autoRecordEnabled) {
    return { recorded: 0, skippedOrPending: 0 };
  }

  const drafts = await upiBridge.getPendingDrafts();
  if (drafts.length === 0) {
    return { recorded: 0, skippedOrPending: 0 };
  }

  let account: AccountDto;
  let categories: CategoryDto[];
  try {
    [account, categories] = await Promise.all([
      ensureTargetAccountForAutoRecord(),
      categoriesApi.list().then((res) => res.items),
    ]);
  } catch {
    return { recorded: 0, skippedOrPending: drafts.length };
  }

  let recorded = 0;
  let skippedOrPending = 0;

  for (const draft of drafts) {
    const category = resolveCategoryForDraft(categories, draft);
    if (!category) {
      skippedOrPending += 1;
      continue;
    }

    try {
      await transactionsApi.create({
        title: draft.merchant,
        merchant: draft.merchant,
        amount: draft.amount,
        type: draft.type,
        categoryId: category.id,
        accountId: account.id,
        paymentMethod: inferPaymentMethodFromDraft(draft),
        transactionDate: draft.detectedAt,
        source: 'UPI_NOTIFICATION',
        externalRef: draft.fingerprintHash,
        notes: `Auto-detected from ${draft.appName}`,
      });
      await upiBridge.dismissDraft(draft.id);
      recorded += 1;
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        error.statusCode >= 400 &&
        error.statusCode < 500
      ) {
        // Non-retryable payload/validation error: keep draft only if actionable, otherwise stop retrying loop silently.
        skippedOrPending += 1;
      } else {
        // Network/server temporarily unavailable: keep in SQLite for automatic retry next foreground/sync.
        skippedOrPending += 1;
      }
    }
  }

  if (queryClient && recorded > 0) {
    await invalidateFinanceQueries(queryClient);
  }

  return { recorded, skippedOrPending };
}

export async function processAutoDetectedDrafts(
  queryClient?: QueryClient,
): Promise<AutoRecordSummary> {
  if (activeAutoProcess) {
    return activeAutoProcess;
  }
  activeAutoProcess = runAutoRecordPass(queryClient).finally(() => {
    activeAutoProcess = null;
  });
  return activeAutoProcess;
}
