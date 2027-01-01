import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import type { ImportPreviewResponse, ImportPreviewRow } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, FileSpreadsheet, Square } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { accountsApi, categoriesApi } from '../../api/endpoints';
import { importsApi } from '../../api/phase3Endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../components/ui/StateViews';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency, formatShortDate } from '../../utils/format';

interface EditableImportRow extends ImportPreviewRow {
  selected: boolean;
  selectedCategoryId: string;
}

export function StatementImportScreen(): React.JSX.Element {
  const queryClient = useQueryClient();
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [editableRows, setEditableRows] = useState<EditableImportRow[]>([]);
  const [uploading, setUploading] = useState(false);

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
  });
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });
  const historyQuery = useQuery({
    queryKey: queryKeys.importsHistory,
    queryFn: importsApi.history,
  });

  const accounts = useMemo(
    () => accountsQuery.data?.items ?? [],
    [accountsQuery.data?.items],
  );
  const categories = useMemo(
    () => categoriesQuery.data?.items ?? [],
    [categoriesQuery.data?.items],
  );

  useEffect(() => {
    if (!selectedAccountId && accounts.length > 0) {
      setSelectedAccountId(accounts[0]!.id);
    }
  }, [accounts, selectedAccountId]);

  const handlePickStatement = async () => {
    if (!selectedAccountId) {
      Alert.alert('Select Account', 'Please create and select an account first.');
      return;
    }

    try {
      const [file] = await pick({
        type: [types.csv, types.xlsx, types.pdf, types.allFiles],
        allowMultiSelection: false,
      });
      if (!file) return;

      setUploading(true);
      const res = await importsApi.preview(
        {
          uri: file.uri,
          name: file.name ?? 'statement.csv',
          type: file.type,
        },
        selectedAccountId,
      );

      setPreview(res);
      setEditableRows(
        res.rows.map((r) => {
          const fallbackCat = categories.find((c) => c.type === r.type);
          return {
            ...r,
            selected: r.error === null && !r.isDuplicate,
            selectedCategoryId: r.suggestedCategoryId ?? fallbackCat?.id ?? '',
          };
        }),
      );
    } catch (error) {
      if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      Alert.alert(
        'Statement Preview Failed',
        error instanceof ApiClientError || error instanceof Error
          ? error.message
          : 'Unable to parse statement file',
      );
    } finally {
      setUploading(false);
    }
  };

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!preview) throw new Error('No statement loaded');
      const selected = editableRows.filter((r) => r.selected && !r.error);
      if (selected.length === 0) {
        throw new Error('Select at least one valid row to import.');
      }

      const missingCat = selected.find((r) => !r.selectedCategoryId);
      if (missingCat) {
        throw new Error(`Please select a category for "${missingCat.title}".`);
      }

      return importsApi.confirm({
        accountId: selectedAccountId,
        fileName: preview.fileName,
        fileType: preview.fileType,
        totalRows: preview.totalRows,
        skippedDuplicateCount: preview.rows.length - selected.length - preview.errorRows,
        errorCount: preview.errorRows,
        rows: selected.map((r) => ({
          transactionDate: r.transactionDate,
          title: r.title.trim() || 'Imported transaction',
          merchant: r.merchant,
          amount: r.amount,
          type: r.type,
          paymentMethod: r.paymentMethod,
          categoryId: r.selectedCategoryId,
          externalRef: r.externalRef,
        })),
      });
    },
    onSuccess: async (res) => {
      await invalidateFinanceQueries(queryClient);
      setPreview(null);
      setEditableRows([]);
      Alert.alert(
        'Import Complete',
        `Imported ${res.batch.importedCount} transactions into ${res.batch.accountName}. Skipped ${res.skippedDuplicates} duplicates.`,
      );
    },
    onError: (err) => {
      Alert.alert(
        'Import Error',
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Unable to confirm import',
      );
    },
  });

  if (accountsQuery.isLoading || categoriesQuery.isLoading) {
    return <LoadingState message="Preparing statement importer..." />;
  }

  const toggleRowSelected = (rowIndex: number) => {
    setEditableRows((prev) =>
      prev.map((row) =>
        row.rowIndex === rowIndex ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const updateRowTitle = (rowIndex: number, title: string) => {
    setEditableRows((prev) =>
      prev.map((row) => (row.rowIndex === rowIndex ? { ...row, title } : row)),
    );
  };

  const updateRowCategory = (rowIndex: number, categoryId: string) => {
    setEditableRows((prev) =>
      prev.map((row) =>
        row.rowIndex === rowIndex ? { ...row, selectedCategoryId: categoryId } : row,
      ),
    );
  };

  const selectedCount = editableRows.filter((r) => r.selected).length;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={historyQuery.isRefetching}
          onRefresh={() => {
            historyQuery.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <Card>
        <View style={styles.rowHeader}>
          <FileSpreadsheet size={18} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Upload Bank Statement (CSV, XLSX, PDF)</Text>
        </View>
        <Text style={styles.mutedText}>
          Records are parsed into an editable preview first and checked against your existing
          ledger for duplicates before saving.
        </Text>

        {accounts.length === 0 ? (
          <EmptyState
            title="No accounts found"
            message="Create a Bank or Cash account first to import statement records."
          />
        ) : (
          <>
            <Text style={styles.label}>Target Account</Text>
            <View style={styles.chipWrap}>
              {accounts.map((acc) => (
                <Pressable
                  key={acc.id}
                  onPress={() => setSelectedAccountId(acc.id)}
                  style={[
                    styles.chip,
                    selectedAccountId === acc.id && styles.chipActive,
                  ]}
                >
                  <Text style={styles.chipText}>{acc.name}</Text>
                </Pressable>
              ))}
            </View>
            <PrimaryButton
              label={uploading ? 'Parsing Statement...' : 'Select Statement File'}
              loading={uploading}
              onPress={() => {
                handlePickStatement().catch(() => undefined);
              }}
            />
          </>
        )}
      </Card>

      {preview ? (
        <Card>
          <View style={styles.previewSummaryHeader}>
            <Text style={styles.cardTitle}>Preview: {preview.fileName}</Text>
            <Badge label={preview.fileType} tone="primary" />
          </View>
          <Text style={styles.mutedText}>
            Total: {preview.totalRows} · Ready: {preview.validRows} · Duplicates:{' '}
            {preview.duplicateRows} · Errors: {preview.errorRows}
          </Text>

          <View style={styles.previewList}>
            {editableRows.map((row) => {
              const matchingCats = categories.filter((c) => c.type === row.type);
              return (
                <View key={row.rowIndex} style={styles.previewItem}>
                  <View style={styles.previewTop}>
                    <Pressable
                      onPress={() => toggleRowSelected(row.rowIndex)}
                      disabled={Boolean(row.error)}
                      style={styles.checkWrap}
                    >
                      {row.selected ? (
                        <CheckSquare size={20} color={COLORS.primary} />
                      ) : (
                        <Square size={20} color={COLORS.textMuted} />
                      )}
                    </Pressable>
                    <TextInput
                      value={row.title}
                      onChangeText={(text) => updateRowTitle(row.rowIndex, text)}
                      style={styles.titleEditInput}
                    />
                    <Text
                      style={[
                        styles.amountText,
                        { color: row.type === 'INCOME' ? COLORS.income : COLORS.expense },
                      ]}
                    >
                      {formatCurrency(row.amount, true)}
                    </Text>
                  </View>

                  <View style={styles.metaRow}>
                    <Text style={styles.mutedText}>
                      {formatShortDate(row.transactionDate)} · {row.type}
                    </Text>
                    {row.isDuplicate ? (
                      <Badge label="Possible Duplicate" tone="warning" />
                    ) : null}
                    {row.error ? <Badge label={row.error} tone="expense" /> : null}
                  </View>

                  {!row.error ? (
                    <View style={styles.catChipsRow}>
                      {matchingCats.slice(0, 6).map((c) => (
                        <Pressable
                          key={c.id}
                          onPress={() => updateRowCategory(row.rowIndex, c.id)}
                          style={[
                            styles.catChip,
                            row.selectedCategoryId === c.id && styles.chipActive,
                          ]}
                        >
                          <Text style={styles.catChipText}>{c.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={styles.confirmRow}>
            <PrimaryButton
              label="Cancel"
              variant="secondary"
              onPress={() => {
                setPreview(null);
                setEditableRows([]);
              }}
              style={styles.halfBtn}
            />
            <PrimaryButton
              label={`Import (${selectedCount})`}
              loading={confirmMutation.isPending}
              onPress={() => confirmMutation.mutate()}
              style={styles.halfBtn}
            />
          </View>
        </Card>
      ) : null}

      <Text style={styles.sectionTitle}>Import History</Text>
      {historyQuery.error ? (
        <ErrorBanner
          message="Unable to load import history"
          onRetry={() => historyQuery.refetch()}
        />
      ) : (historyQuery.data?.items ?? []).length === 0 ? (
        <EmptyState
          title="No statement imports yet"
          message="Completed CSV, XLSX, and PDF imports will be tracked here for auditability."
        />
      ) : (
        (historyQuery.data?.items ?? []).map((batch) => (
          <Card key={batch.id} style={styles.historyCard}>
            <View style={styles.previewSummaryHeader}>
              <Text style={styles.historyName}>{batch.fileName}</Text>
              <Badge label={batch.fileType} tone="primary" />
            </View>
            <Text style={styles.mutedText}>
              Account: {batch.accountName} · {formatShortDate(batch.createdAt)}
            </Text>
            <Text style={styles.mutedText}>
              Imported: {batch.importedCount} · Skipped Duplicates:{' '}
              {batch.skippedDuplicateCount} · Errors: {batch.errorCount}
            </Text>
          </Card>
        ))
      )}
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
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mutedText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: SPACING.md,
    marginBottom: SPACING.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  chipActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  previewSummaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewList: {
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  previewItem: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: 6,
  },
  previewTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  checkWrap: {
    padding: 2,
  },
  titleEditInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 4,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  amountText: {
    fontSize: 13,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  catChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  catChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  catChipText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  confirmRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  halfBtn: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  historyCard: {
    gap: 4,
  },
  historyName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});
