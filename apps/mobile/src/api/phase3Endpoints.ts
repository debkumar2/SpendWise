import {
  BACKUP_ROUTE_PREFIX,
  IMPORTS_ROUTE_PREFIX,
  INSIGHTS_ROUTE_PREFIX,
  NOTIFICATIONS_ROUTE_PREFIX,
  RECURRING_ROUTE_PREFIX,
  REPORTS_ROUTE_PREFIX,
  SYNC_ROUTE_PREFIX,
  type BackupPayload,
  type CreateRecurringRuleInput,
  type CustomReportQuery,
  type CustomReportResponse,
  type ExportReportQuery,
  type ImportBatchDto,
  type ImportConfirmInput,
  type ImportConfirmResponse,
  type ImportPreviewResponse,
  type InsightsResponse,
  type MonthlyReportResponse,
  type NotificationAlertDto,
  type NotificationPreferenceDto,
  type NotificationsListResponse,
  type QuarterlyReportResponse,
  type RecurringListResponse,
  type RecurringRuleDto,
  type RestoreBackupInput,
  type RestoreResult,
  type SyncBatchInput,
  type SyncBatchResponse,
  type UpdateNotificationPreferencesInput,
  type UpdateRecurringRuleInput,
  type YearlyReportResponse,
} from '@spendwise/shared';
import {
  apiBinaryBase64Download,
  apiMultipartRequest,
  apiRequest,
} from './client';
import { toQueryString } from './endpoints';

export const reportsApi = {
  monthly: (month?: number, year?: number) =>
    apiRequest<MonthlyReportResponse>(
      `${REPORTS_ROUTE_PREFIX}/monthly${toQueryString({ month, year })}`,
    ),
  quarterly: (quarter?: number, year?: number) =>
    apiRequest<QuarterlyReportResponse>(
      `${REPORTS_ROUTE_PREFIX}/quarterly${toQueryString({ quarter, year })}`,
    ),
  yearly: (year?: number) =>
    apiRequest<YearlyReportResponse>(
      `${REPORTS_ROUTE_PREFIX}/yearly${toQueryString({ year })}`,
    ),
  custom: (query: CustomReportQuery) =>
    apiRequest<CustomReportResponse>(
      `${REPORTS_ROUTE_PREFIX}/custom${toQueryString({
        startDate: query.startDate,
        endDate: query.endDate,
        type: query.type,
        categoryId: query.categoryId,
        accountId: query.accountId,
      })}`,
    ),
  downloadExportBase64: (format: 'pdf' | 'xlsx', query: Partial<ExportReportQuery>) =>
    apiBinaryBase64Download(
      `${REPORTS_ROUTE_PREFIX}/export/${format}${toQueryString({
        periodType: query.periodType,
        month: query.month,
        quarter: query.quarter,
        year: query.year,
        startDate: query.startDate,
        endDate: query.endDate,
        type: query.type,
        categoryId: query.categoryId,
        accountId: query.accountId,
      })}`,
    ),
};

export const insightsApi = {
  monthly: (month?: number, year?: number) =>
    apiRequest<InsightsResponse>(
      `${INSIGHTS_ROUTE_PREFIX}${toQueryString({ month, year })}`,
    ),
};

export const importsApi = {
  preview: (file: { uri: string; name: string; type?: string | null }, accountId?: string) => {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.type ?? 'application/octet-stream',
    } as unknown as Blob);
    if (accountId) {
      formData.append('accountId', accountId);
    }
    return apiMultipartRequest<ImportPreviewResponse>(
      `${IMPORTS_ROUTE_PREFIX}/preview`,
      formData,
    );
  },
  confirm: (input: ImportConfirmInput) =>
    apiRequest<ImportConfirmResponse>(`${IMPORTS_ROUTE_PREFIX}/confirm`, {
      method: 'POST',
      body: input,
    }),
  history: () =>
    apiRequest<{ items: ImportBatchDto[] }>(`${IMPORTS_ROUTE_PREFIX}/history`),
};

export const recurringApi = {
  list: () => apiRequest<RecurringListResponse>(RECURRING_ROUTE_PREFIX),
  create: (input: CreateRecurringRuleInput) =>
    apiRequest<{ rule: RecurringRuleDto }>(RECURRING_ROUTE_PREFIX, {
      method: 'POST',
      body: input,
    }),
  update: (id: string, input: UpdateRecurringRuleInput) =>
    apiRequest<{ rule: RecurringRuleDto }>(`${RECURRING_ROUTE_PREFIX}/${id}`, {
      method: 'PATCH',
      body: input,
    }),
  pause: (id: string) =>
    apiRequest<{ rule: RecurringRuleDto }>(`${RECURRING_ROUTE_PREFIX}/${id}/pause`, {
      method: 'POST',
    }),
  resume: (id: string) =>
    apiRequest<{ rule: RecurringRuleDto }>(`${RECURRING_ROUTE_PREFIX}/${id}/resume`, {
      method: 'POST',
    }),
  processDue: () =>
    apiRequest<{ processedCount: number; createdTransactionIds: string[] }>(
      `${RECURRING_ROUTE_PREFIX}/process-due`,
      { method: 'POST' },
    ),
  remove: (id: string) =>
    apiRequest<null>(`${RECURRING_ROUTE_PREFIX}/${id}`, {
      method: 'DELETE',
    }),
};

export const notificationsApi = {
  getPreferences: () =>
    apiRequest<NotificationPreferenceDto>(`${NOTIFICATIONS_ROUTE_PREFIX}/preferences`),
  updatePreferences: (input: UpdateNotificationPreferencesInput) =>
    apiRequest<NotificationPreferenceDto>(`${NOTIFICATIONS_ROUTE_PREFIX}/preferences`, {
      method: 'PATCH',
      body: input,
    }),
  listAlerts: () =>
    apiRequest<NotificationsListResponse>(`${NOTIFICATIONS_ROUTE_PREFIX}/alerts`),
  markRead: (id: string) =>
    apiRequest<NotificationAlertDto>(`${NOTIFICATIONS_ROUTE_PREFIX}/alerts/${id}/read`, {
      method: 'POST',
    }),
};

export const backupApi = {
  exportBackup: () =>
    apiRequest<BackupPayload>(`${BACKUP_ROUTE_PREFIX}/export`),
  restoreBackup: (input: RestoreBackupInput) =>
    apiRequest<RestoreResult>(`${BACKUP_ROUTE_PREFIX}/restore`, {
      method: 'POST',
      body: input,
    }),
};

export const syncApi = {
  batch: (input: SyncBatchInput) =>
    apiRequest<SyncBatchResponse>(`${SYNC_ROUTE_PREFIX}/batch`, {
      method: 'POST',
      body: input,
    }),
};
