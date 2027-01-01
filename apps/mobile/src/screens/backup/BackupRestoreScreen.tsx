import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import type { BackupPayload } from '@spendwise/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CloudSync, DatabaseBackup, ShieldAlert, Trash2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { authApi } from '../../api/endpoints';
import { backupApi } from '../../api/phase3Endpoints';
import { invalidateFinanceQueries } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge } from '../../components/ui/StateViews';
import { filesBridge, utf8ToBase64 } from '../../native/files';
import type { OfflineMutationRecord } from '../../native/storage';
import { useAuthStore } from '../../state/authStore';
import {
  dismissOfflineQueueItem,
  getOfflineQueueItems,
  syncOfflineQueueNow,
} from '../../storage/offlineQueue';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { toIsoDateInput } from '../../utils/format';

export function BackupRestoreScreen(): React.JSX.Element {
  const queryClient = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);

  const [queueItems, setQueueItems] = useState<OfflineMutationRecord[]>([]);
  const [restoreMode, setRestoreMode] = useState<'MERGE' | 'REPLACE'>('MERGE');
  const [exporting, setExporting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');

  const loadQueue = useCallback(async () => {
    const items = await getOfflineQueueItems();
    setQueueItems(items);
  }, []);

  useEffect(() => {
    loadQueue().catch(() => undefined);
  }, [loadQueue]);

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const payload = await backupApi.exportBackup();
      const jsonText = JSON.stringify(payload, null, 2);
      const base64 = utf8ToBase64(jsonText);
      const fileName = `spendwise-backup-${toIsoDateInput()}.json`;

      Alert.alert(
        'Backup Ready',
        `Exported ${payload.accounts.length} accounts, ${payload.categories.length} categories, ${payload.transactions.length} transactions, and ${payload.budgets.length} budgets.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Save to Device / Cloud Drive',
            onPress: () => {
              filesBridge
                .saveBase64File(fileName, 'application/json', base64)
                .then((saved) => {
                  if (saved) Alert.alert('Backup Saved', `Saved ${fileName}.`);
                })
                .catch((err) =>
                  Alert.alert('Save Error', err instanceof Error ? err.message : 'Save failed'),
                );
            },
          },
          {
            text: 'Share JSON',
            onPress: () => {
              filesBridge
                .shareBase64File(fileName, 'application/json', base64)
                .catch((err) =>
                  Alert.alert('Share Error', err instanceof Error ? err.message : 'Share failed'),
                );
            },
          },
        ],
      );
    } catch (error) {
      Alert.alert(
        'Backup Failed',
        error instanceof ApiClientError ? error.message : 'Unable to export backup',
      );
    } finally {
      setExporting(false);
    }
  };

  const restoreMutation = useMutation({
    mutationFn: async (input: { backup: BackupPayload; confirmOverwrite: boolean }) =>
      backupApi.restoreBackup({
        mode: restoreMode,
        confirmOverwrite: input.confirmOverwrite,
        backup: input.backup,
      }),
    onSuccess: async (res) => {
      await invalidateFinanceQueries(queryClient);
      Alert.alert(
        'Restore Complete',
        `Accounts: ${res.accountsRestored}, Categories: ${res.categoriesRestored}, Transactions: ${res.transactionsRestored} restored (${res.transactionsSkipped} duplicates skipped).`,
      );
    },
    onError: (err) => {
      Alert.alert(
        'Restore Failed',
        err instanceof ApiClientError ? err.message : 'Invalid or corrupted backup file',
      );
    },
  });

  const handlePickBackup = async () => {
    try {
      const [file] = await pick({
        type: [types.json, types.allFiles],
        allowMultiSelection: false,
      });
      if (!file) return;

      const jsonStr = await filesBridge.readTextFromUri(file.uri);
      const parsed = JSON.parse(jsonStr) as BackupPayload;

      if (restoreMode === 'REPLACE') {
        Alert.alert(
          'Confirm Overwrite',
          'REPLACE mode deletes your current accounts, transactions, budgets, and recurring schedules before restoring this backup. Continue?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Replace Everything',
              style: 'destructive',
              onPress: () =>
                restoreMutation.mutate({ backup: parsed, confirmOverwrite: true }),
            },
          ],
        );
      } else {
        Alert.alert(
          'Confirm Merge Restore',
          `Merge ${parsed.transactions?.length ?? 0} transactions from backup into your existing account? Duplicates will be skipped.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Merge Restore',
              onPress: () =>
                restoreMutation.mutate({ backup: parsed, confirmOverwrite: false }),
            },
          ],
        );
      }
    } catch (error) {
      if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      Alert.alert(
        'File Error',
        error instanceof Error ? error.message : 'Unable to read selected JSON backup',
      );
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await syncOfflineQueueNow(queryClient);
      await loadQueue();
      Alert.alert(
        'Sync Result',
        `Applied: ${res.applied}, Duplicate Skipped: ${res.skippedDuplicates}, Conflicts: ${res.conflicts}`,
      );
    } finally {
      setSyncing(false);
    }
  };

  const deleteAccountMutation = useMutation({
    mutationFn: () => authApi.deleteAccount(deletePassword),
    onSuccess: async () => {
      await clearSession({ wipeLocalData: true });
      queryClient.clear();
    },
    onError: (err) => {
      Alert.alert(
        'Account Deletion Failed',
        err instanceof ApiClientError ? err.message : 'Unable to delete account',
      );
    },
  });

  const handleDeleteAccount = () => {
    if (deletePassword.length < 8) {
      Alert.alert('Password Required', 'Enter your account password to confirm deletion.');
      return;
    }
    Alert.alert(
      'Permanently Delete Account',
      'All accounts, transactions, budgets, recurring rules, and local data will be permanently erased. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Forever',
          style: 'destructive',
          onPress: () => deleteAccountMutation.mutate(),
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card style={styles.card}>
        <View style={styles.rowHeader}>
          <CloudSync size={18} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Offline Queue & Synchronization</Text>
        </View>
        <Text style={styles.mutedText}>
          Queued local mutations waiting in SQLite: {queueItems.length}
        </Text>
        {queueItems.map((item) => (
          <View key={item.id} style={styles.queueRow}>
            <View style={styles.queueInfo}>
              <Text style={styles.queueTitle}>{item.id}</Text>
              <Text style={styles.mutedText}>
                {item.status}
                {item.errorMessage ? ` — ${item.errorMessage}` : ''}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                dismissOfflineQueueItem(item.id)
                  .then(loadQueue)
                  .catch(() => undefined);
              }}
            >
              <Trash2 size={16} color={COLORS.danger} />
            </Pressable>
          </View>
        ))}
        <PrimaryButton
          label={syncing ? 'Syncing...' : 'Sync Offline Queue Now'}
          loading={syncing}
          onPress={() => {
            handleSyncNow().catch(() => undefined);
          }}
        />
      </Card>

      <Card style={styles.card}>
        <View style={styles.rowHeader}>
          <DatabaseBackup size={18} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Personal Data Backup & Cloud Export</Text>
        </View>
        <Text style={styles.mutedText}>
          Export a SHA-256 checksummed JSON snapshot of all accounts, categories, budgets,
          recurring schedules, and transactions for safe local or cloud drive storage.
        </Text>
        <PrimaryButton
          label={exporting ? 'Preparing Backup...' : 'Export Personal Data Backup'}
          loading={exporting}
          onPress={() => {
            handleExportBackup().catch(() => undefined);
          }}
        />

        <Text style={styles.subTitle}>Restore Backup Mode</Text>
        <View style={styles.modeRow}>
          {(['MERGE', 'REPLACE'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setRestoreMode(m)}
              style={[styles.modeChip, restoreMode === m && styles.modeChipActive]}
            >
              <Text style={styles.modeChipText}>
                {m === 'MERGE' ? 'Merge Safely' : 'Replace All'}
              </Text>
            </Pressable>
          ))}
        </View>
        <PrimaryButton
          label="Restore from JSON Backup File"
          variant="secondary"
          loading={restoreMutation.isPending}
          onPress={() => {
            handlePickBackup().catch(() => undefined);
          }}
        />
      </Card>

      <Card style={styles.dangerCard}>
        <View style={styles.rowHeader}>
          <ShieldAlert size={18} color={COLORS.danger} />
          <Text style={[styles.cardTitle, { color: COLORS.danger }]}>
            Danger Zone — Delete Account
          </Text>
          <Badge label="Irreversible" tone="expense" />
        </View>
        <Text style={styles.mutedText}>
          Permanently erase your SpendWise profile and all server and local SQLite data.
        </Text>
        <TextInput
          value={deletePassword}
          onChangeText={setDeletePassword}
          placeholder="Confirm with your current password"
          placeholderTextColor={COLORS.textMuted}
          secureTextEntry
          style={styles.passwordInput}
        />
        <PrimaryButton
          label="Delete My Account Permanently"
          variant="danger"
          loading={deleteAccountMutation.isPending}
          onPress={handleDeleteAccount}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  card: {
    gap: SPACING.sm,
  },
  dangerCard: {
    gap: SPACING.sm,
    borderColor: '#FECACA',
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mutedText: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 17,
  },
  subTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: SPACING.xs,
  },
  modeRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  modeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
  },
  modeChipActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  modeChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  queueInfo: {
    flex: 1,
  },
  queueTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  passwordInput: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    minHeight: 42,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
  },
});
