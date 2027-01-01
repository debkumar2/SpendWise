import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type {
  PaymentMethod,
  TransactionDto,
  TransactionType,
} from '@spendwise/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { accountsApi, categoriesApi, transactionsApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { getOfflineQueueItems, syncOfflineQueueNow } from '../../storage/offlineQueue';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import {
  formatCurrency,
  formatPaymentMethodLabel,
  formatShortDate,
  formatSignedCurrency,
  toIsoDateInput,
} from '../../utils/format';

type DatePreset = 'ALL' | 'THIS_MONTH' | 'LAST_30' | 'CUSTOM';

export function TransactionsScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('THIS_MONTH');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [merchantFilter, setMerchantFilter] = useState('');
  const [categoryIdFilter, setCategoryIdFilter] = useState<string | undefined>(undefined);
  const [accountIdFilter, setAccountIdFilter] = useState<string | undefined>(undefined);
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | undefined>(undefined);
  const [minAmountText, setMinAmountText] = useState('');
  const [maxAmountText, setMaxAmountText] = useState('');
  const [sortBy, setSortBy] = useState<'transactionDate' | 'amount'>('transactionDate');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [page, setPage] = useState(1);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
  });
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });

  useFocusEffect(
    useCallback(() => {
      getOfflineQueueItems()
        .then((items) => setOfflineQueueCount(items.length))
        .catch(() => setOfflineQueueCount(0));
    }, []),
  );

  const dateRange = useMemo(() => {
    const now = new Date();
    if (datePreset === 'THIS_MONTH') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      return {
        startDate: toIsoDateInput(monthStart),
        endDate: toIsoDateInput(now),
      };
    }
    if (datePreset === 'LAST_30') {
      const start = new Date(now.getTime() - 29 * 86400000);
      return {
        startDate: toIsoDateInput(start),
        endDate: toIsoDateInput(now),
      };
    }
    if (datePreset === 'CUSTOM') {
      return {
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(customStart.trim())
          ? customStart.trim()
          : undefined,
        endDate: /^\d{4}-\d{2}-\d{2}$/.test(customEnd.trim())
          ? customEnd.trim()
          : undefined,
      };
    }
    return { startDate: undefined, endDate: undefined };
  }, [customEnd, customStart, datePreset]);

  const parsedMin = Number(minAmountText);
  const parsedMax = Number(maxAmountText);

  const filter = useMemo(
    () => ({
      type: typeFilter === 'ALL' ? undefined : typeFilter,
      categoryId: categoryIdFilter,
      accountId: accountIdFilter,
      paymentMethod: methodFilter,
      merchant: merchantFilter.trim() || undefined,
      minAmount:
        minAmountText.trim() && Number.isFinite(parsedMin) && parsedMin >= 0
          ? parsedMin
          : undefined,
      maxAmount:
        maxAmountText.trim() && Number.isFinite(parsedMax) && parsedMax >= 0
          ? parsedMax
          : undefined,
      sortBy,
      sortOrder,
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      search: appliedSearch || undefined,
      page,
      limit: 15,
    }),
    [
      accountIdFilter,
      appliedSearch,
      categoryIdFilter,
      dateRange.endDate,
      dateRange.startDate,
      maxAmountText,
      merchantFilter,
      methodFilter,
      minAmountText,
      page,
      parsedMax,
      parsedMin,
      sortBy,
      sortOrder,
      typeFilter,
    ],
  );

  const txQuery = useQuery({
    queryKey: queryKeys.transactions(filter),
    queryFn: () => transactionsApi.list(filter),
  });

  const clearAllFilters = () => {
    setTypeFilter('ALL');
    setDatePreset('ALL');
    setCustomStart('');
    setCustomEnd('');
    setSearchInput('');
    setAppliedSearch('');
    setMerchantFilter('');
    setCategoryIdFilter(undefined);
    setAccountIdFilter(undefined);
    setMethodFilter(undefined);
    setMinAmountText('');
    setMaxAmountText('');
    setSortBy('transactionDate');
    setSortOrder('desc');
    setPage(1);
  };

  const hasActiveFilters =
    typeFilter !== 'ALL' ||
    datePreset !== 'THIS_MONTH' ||
    appliedSearch !== '' ||
    merchantFilter !== '' ||
    Boolean(categoryIdFilter) ||
    Boolean(accountIdFilter) ||
    Boolean(methodFilter) ||
    minAmountText !== '' ||
    maxAmountText !== '' ||
    sortBy !== 'transactionDate' ||
    sortOrder !== 'desc';

  const errorMessage =
    txQuery.error instanceof ApiClientError
      ? txQuery.error.message
      : txQuery.error instanceof Error
        ? txQuery.error.message
        : null;

  const items = txQuery.data?.items ?? [];
  const pagination = txQuery.data?.pagination;
  const summary = txQuery.data?.summary;

  const handleSyncOffline = async () => {
    const res = await syncOfflineQueueNow(queryClient);
    const q = await getOfflineQueueItems();
    setOfflineQueueCount(q.length);
    Alert.alert(
      'Offline Sync',
      `Applied ${res.applied}, skipped ${res.skippedDuplicates}, conflicts ${res.conflicts}.`,
    );
  };

  const renderHeader = () => (
    <View style={styles.headerSection}>
      {offlineQueueCount > 0 ? (
        <Pressable onPress={handleSyncOffline} style={styles.syncPill}>
          <Text style={styles.syncPillText}>
            {offlineQueueCount} queued offline transaction(s) — Tap to Sync
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={17} color={COLORS.textMuted} />
          <TextInput
            value={searchInput}
            onChangeText={(text) => {
              setSearchInput(text);
              if (text === '') {
                setAppliedSearch('');
                setPage(1);
              }
            }}
            onSubmitEditing={() => {
              setAppliedSearch(searchInput.trim());
              setPage(1);
            }}
            placeholder="Search title, merchant, notes..."
            placeholderTextColor={COLORS.textMuted}
            returnKeyType="search"
            style={styles.searchInput}
          />
          {searchInput.length > 0 ? (
            <Pressable
              onPress={() => {
                setSearchInput('');
                setAppliedSearch('');
                setPage(1);
              }}
            >
              <X size={16} color={COLORS.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          accessibilityLabel="Toggle Advanced Filters"
          onPress={() => setShowAdvanced((v) => !v)}
          style={[styles.filterIconBtn, showAdvanced && styles.filterIconBtnActive]}
        >
          <SlidersHorizontal
            size={18}
            color={showAdvanced ? COLORS.primaryDark : COLORS.textSecondary}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add Transaction"
          onPress={() => navigation.navigate('TransactionForm', {})}
          style={styles.addFabInline}
        >
          <Plus size={20} color={COLORS.white} />
        </Pressable>
      </View>

      <View style={styles.chipRow}>
        {(['ALL', 'EXPENSE', 'INCOME', 'TRANSFER'] as const).map((option) => {
          const active = typeFilter === option;
          return (
            <Pressable
              key={option}
              onPress={() => {
                setTypeFilter(option);
                setPage(1);
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {option === 'ALL'
                  ? 'All'
                  : option === 'EXPENSE'
                    ? 'Expenses'
                    : option === 'INCOME'
                      ? 'Income'
                      : 'Transfers'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.chipRow}>
        {(
          [
            ['THIS_MONTH', 'This Month'],
            ['LAST_30', 'Last 30 Days'],
            ['ALL', 'All Dates'],
            ['CUSTOM', 'Custom'],
          ] as const
        ).map(([preset, label]) => {
          const active = datePreset === preset;
          return (
            <Pressable
              key={preset}
              onPress={() => {
                setDatePreset(preset);
                setPage(1);
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {datePreset === 'CUSTOM' ? (
        <View style={styles.customDateRow}>
          <TextInput
            value={customStart}
            onChangeText={(v) => {
              setCustomStart(v);
              setPage(1);
            }}
            placeholder="Start YYYY-MM-DD"
            placeholderTextColor={COLORS.textMuted}
            style={styles.dateInput}
          />
          <TextInput
            value={customEnd}
            onChangeText={(v) => {
              setCustomEnd(v);
              setPage(1);
            }}
            placeholder="End YYYY-MM-DD"
            placeholderTextColor={COLORS.textMuted}
            style={styles.dateInput}
          />
        </View>
      ) : null}

      {showAdvanced ? (
        <Card style={styles.advCard}>
          <View style={styles.advHeader}>
            <Text style={styles.advTitle}>Advanced Search & Sort</Text>
            {hasActiveFilters ? (
              <Pressable onPress={clearAllFilters}>
                <Text style={styles.clearLink}>Clear All</Text>
              </Pressable>
            ) : null}
          </View>

          <TextInput
            value={merchantFilter}
            onChangeText={(v) => {
              setMerchantFilter(v);
              setPage(1);
            }}
            placeholder="Merchant contains (e.g., Zomato, Uber)"
            placeholderTextColor={COLORS.textMuted}
            style={styles.dateInput}
          />

          <View style={styles.customDateRow}>
            <TextInput
              value={minAmountText}
              onChangeText={(v) => {
                setMinAmountText(v);
                setPage(1);
              }}
              placeholder="Min ₹"
              keyboardType="decimal-pad"
              placeholderTextColor={COLORS.textMuted}
              style={styles.dateInput}
            />
            <TextInput
              value={maxAmountText}
              onChangeText={(v) => {
                setMaxAmountText(v);
                setPage(1);
              }}
              placeholder="Max ₹"
              keyboardType="decimal-pad"
              placeholderTextColor={COLORS.textMuted}
              style={styles.dateInput}
            />
          </View>

          <Text style={styles.subLabel}>Sort By</Text>
          <View style={styles.chipRow}>
            <Pressable
              onPress={() => {
                setSortBy('transactionDate');
                setPage(1);
              }}
              style={[styles.chip, sortBy === 'transactionDate' && styles.chipActive]}
            >
              <Text style={styles.chipText}>Date</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setSortBy('amount');
                setPage(1);
              }}
              style={[styles.chip, sortBy === 'amount' && styles.chipActive]}
            >
              <Text style={styles.chipText}>Amount</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'));
                setPage(1);
              }}
              style={styles.chip}
            >
              <Text style={styles.chipText}>
                {sortOrder === 'desc' ? 'High -> Low / Newest' : 'Low -> High / Oldest'}
              </Text>
            </Pressable>
          </View>

          <Text style={styles.subLabel}>Payment Method</Text>
          <View style={styles.chipRow}>
            {(['UPI', 'CARD', 'CASH', 'BANK_TRANSFER', 'OTHER'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => {
                  setMethodFilter((prev) => (prev === m ? undefined : m));
                  setPage(1);
                }}
                style={[styles.chip, methodFilter === m && styles.chipActive]}
              >
                <Text style={styles.chipText}>{formatPaymentMethodLabel(m)}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.subLabel}>Account</Text>
          <View style={styles.chipRow}>
            {(accountsQuery.data?.items ?? []).map((acc) => (
              <Pressable
                key={acc.id}
                onPress={() => {
                  setAccountIdFilter((prev) => (prev === acc.id ? undefined : acc.id));
                  setPage(1);
                }}
                style={[styles.chip, accountIdFilter === acc.id && styles.chipActive]}
              >
                <Text style={styles.chipText}>{acc.name}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.subLabel}>Category</Text>
          <View style={styles.chipRow}>
            {(categoriesQuery.data?.items ?? []).slice(0, 14).map((cat) => (
              <Pressable
                key={cat.id}
                onPress={() => {
                  setCategoryIdFilter((prev) => (prev === cat.id ? undefined : cat.id));
                  setPage(1);
                }}
                style={[styles.chip, categoryIdFilter === cat.id && styles.chipActive]}
              >
                <Text style={styles.chipText}>{cat.name}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {summary ? (
        <Card style={styles.totalsCard}>
          <View style={styles.totalCol}>
            <Text style={styles.totalLabel}>Filtered Income</Text>
            <Text style={[styles.totalValue, { color: COLORS.income }]}>
              {formatCurrency(summary.totalIncome, true)}
            </Text>
          </View>
          <View style={styles.totalDivider} />
          <View style={styles.totalCol}>
            <Text style={styles.totalLabel}>Filtered Expense</Text>
            <Text style={[styles.totalValue, { color: COLORS.expense }]}>
              {formatCurrency(summary.totalExpense, true)}
            </Text>
          </View>
        </Card>
      ) : null}

      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => txQuery.refetch()} />
      ) : null}
    </View>
  );

  if (txQuery.isLoading) {
    return (
      <View style={styles.screen}>
        {renderHeader()}
        <LoadingState message="Loading transactions..." />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={renderHeader}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={txQuery.isRefetching}
            onRefresh={() => {
              txQuery.refetch().catch(() => undefined);
            }}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          <EmptyState
            title="No matching transactions"
            message="Record a new transaction or clear your active filters."
            actionLabel={hasActiveFilters ? 'Clear All Filters' : 'Add Transaction'}
            onAction={
              hasActiveFilters
                ? clearAllFilters
                : () => navigation.navigate('TransactionForm', {})
            }
          />
        }
        renderItem={({ item }) => (
          <TransactionRowCard
            item={item}
            onPress={() => navigation.navigate('TransactionDetail', { transactionId: item.id })}
          />
        )}
        ListFooterComponent={
          pagination && pagination.totalPages > 1 ? (
            <View style={styles.paginationRow}>
              <PrimaryButton
                label="Previous"
                variant="secondary"
                disabled={!pagination.hasPreviousPage}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
                style={styles.pageBtn}
              />
              <Text style={styles.pageLabel}>
                Page {pagination.page} of {pagination.totalPages}
              </Text>
              <PrimaryButton
                label="Next"
                variant="secondary"
                disabled={!pagination.hasNextPage}
                onPress={() => setPage((p) => p + 1)}
                style={styles.pageBtn}
              />
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

function TransactionRowCard({
  item,
  onPress,
}: {
  item: TransactionDto;
  onPress: () => void;
}): React.JSX.Element {
  const sourceBadge =
    item.source === 'RECURRING'
      ? 'Recurring'
      : item.source === 'STATEMENT_IMPORT'
        ? 'Imported'
        : item.source === 'UPI_NOTIFICATION'
          ? 'UPI Auto'
          : null;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.itemWrap, pressed && styles.pressed]}
    >
      <Card style={styles.itemCard}>
        <View style={styles.itemRow}>
          <CategoryIcon
            icon={item.category?.icon ?? 'arrow-left-right'}
            color={item.category?.color ?? COLORS.primary}
          />
          <View style={styles.itemCenter}>
            <View style={styles.titleLine}>
              <Text style={styles.itemTitle} numberOfLines={1}>
                {item.title}
              </Text>
              {sourceBadge ? <Badge label={sourceBadge} tone="primary" /> : null}
            </View>
            <Text style={styles.itemMeta} numberOfLines={1}>
              {item.category?.name ??
                (item.transferAccount
                  ? `Transfer -> ${item.transferAccount.name}`
                  : 'Transfer')}{' '}
              · {item.account.name} · {formatPaymentMethodLabel(item.paymentMethod)}
            </Text>
            <Text style={styles.itemDate}>
              {item.merchant ? `${item.merchant} · ` : ''}
              {formatShortDate(item.transactionDate)}
            </Text>
          </View>
          <Text
            style={[
              styles.itemAmount,
              {
                color:
                  item.type === 'INCOME'
                    ? COLORS.income
                    : item.type === 'TRANSFER'
                      ? COLORS.primaryDark
                      : COLORS.expense,
              },
            ]}
          >
            {formatSignedCurrency(item.amount, item.type)}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  headerSection: {
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  syncPill: {
    backgroundColor: COLORS.warningTint,
    padding: SPACING.xs + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  syncPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.warning,
    textAlign: 'center',
  },
  searchRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    alignItems: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    minHeight: 44,
    gap: SPACING.xs,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    paddingVertical: SPACING.xs,
  },
  filterIconBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterIconBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  addFabInline: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  chip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.pill,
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
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  customDateRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  dateInput: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    minHeight: 40,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  advCard: {
    gap: SPACING.xs,
  },
  advHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  advTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  clearLink: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.danger,
  },
  subLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 4,
  },
  totalsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  totalCol: {
    flex: 1,
    alignItems: 'center',
  },
  totalDivider: {
    width: 1,
    height: 28,
    backgroundColor: COLORS.border,
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  totalValue: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  itemWrap: {
    marginBottom: SPACING.xs + 2,
  },
  pressed: {
    opacity: 0.85,
  },
  itemCard: {
    paddingVertical: SPACING.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  itemCenter: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  itemMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  itemDate: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  itemAmount: {
    fontSize: 15,
    fontWeight: '800',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  pageBtn: {
    minWidth: 96,
    minHeight: 40,
  },
  pageLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
