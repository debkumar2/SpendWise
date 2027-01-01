import type { CounterpartySummaryPoint } from '@spendwise/shared';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { CompositeNavigationProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart2,
  BellRing,
  CloudOff,
  FileSpreadsheet,
  LayoutGrid,
  Sparkles,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiClientError } from '../../api/client';
import { dashboardApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { CategoryBreakdownChart } from '../../components/charts/CategoryBreakdownChart';
import { IncomeExpenseChart } from '../../components/charts/IncomeExpenseChart';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../components/ui/StateViews';
import { localStorageBridge } from '../../native/storage';
import { upiBridge } from '../../native/upi';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../state/authStore';
import { processAutoDetectedDrafts } from '../../storage/autoUpiRecorder';
import { getOfflineQueueItems, syncOfflineQueueNow } from '../../storage/offlineQueue';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import {
  formatCurrency,
  formatShortDate,
  formatSignedCurrency,
} from '../../utils/format';

type DashboardNavProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'DashboardTab'>,
  NativeStackNavigationProp<RootStackParamList>
>;

export function DashboardScreen(): React.JSX.Element {
  const navigation = useNavigation<DashboardNavProp>();
  const user = useAuthStore((state) => state.user);
  const queryClient = useQueryClient();

  const [offlineCount, setOfflineCount] = useState(0);
  const [upiPendingCount, setUpiPendingCount] = useState(0);
  const [autoTrackingReady, setAutoTrackingReady] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard(),
    queryFn: async () => {
      const result = await dashboardApi.summary();
      await localStorageBridge.setCachedSnapshot('dashboard_summary', result);
      return result;
    },
  });

  const refreshLocalCounts = useCallback(async () => {
    try {
      await processAutoDetectedDrafts(queryClient);
      const [queue, drafts, granted, enabled] = await Promise.all([
        getOfflineQueueItems(),
        upiBridge.getPendingDrafts(),
        upiBridge.isNotificationAccessGranted(),
        upiBridge.isDetectionEnabled(),
      ]);
      setOfflineCount(queue.length);
      setUpiPendingCount(drafts.length);
      setAutoTrackingReady(!upiBridge.isSupported() || (granted && enabled));
    } catch {
      // Ignore native bridge unavailability in non-Android environments
    }
  }, [queryClient]);

  useFocusEffect(
    useCallback(() => {
      refreshLocalCounts().catch(() => undefined);
    }, [refreshLocalCounts]),
  );

  useEffect(() => {
    const unsub = upiBridge.subscribeDraftDetected(() => {
      refreshLocalCounts().catch(() => undefined);
    });
    return unsub;
  }, [refreshLocalCounts]);

  const handleSyncOffline = async () => {
    setSyncing(true);
    try {
      const result = await syncOfflineQueueNow(queryClient);
      await refreshLocalCounts();
      Alert.alert(
        'Offline Sync',
        `Synced ${result.applied} item(s). Skipped ${result.skippedDuplicates} duplicate(s), ${result.conflicts} conflict(s).`,
      );
    } finally {
      setSyncing(false);
    }
  };

  if (dashboardQuery.isLoading) {
    return <LoadingState message="Loading financial overview..." />;
  }

  const errorMessage =
    dashboardQuery.error instanceof ApiClientError
      ? dashboardQuery.error.message
      : dashboardQuery.error instanceof Error
        ? dashboardQuery.error.message
        : null;

  const data = dashboardQuery.data;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={dashboardQuery.isRefetching}
          onRefresh={() => {
            dashboardQuery.refetch().catch(() => undefined);
            refreshLocalCounts().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => dashboardQuery.refetch()} />
      ) : null}

      {offlineCount > 0 ? (
        <Pressable
          onPress={handleSyncOffline}
          disabled={syncing}
          style={styles.offlineBanner}
        >
          <CloudOff size={18} color={COLORS.warning} />
          <Text style={styles.bannerText}>
            {offlineCount} offline transaction(s) queued. Tap to sync now.
          </Text>
        </Pressable>
      ) : null}

      {!autoTrackingReady ? (
        <Pressable
          onPress={() => navigation.navigate('UpiReview')}
          style={styles.upiBanner}
        >
          <BellRing size={18} color={COLORS.primaryDark} />
          <Text style={styles.upiBannerText}>
            Enable Automatic UPI &amp; Bank SMS Tracking to record salary &amp; spending
            automatically.
          </Text>
        </Pressable>
      ) : null}

      {upiPendingCount > 0 ? (
        <Pressable
          onPress={() => navigation.navigate('UpiReview')}
          style={styles.upiBanner}
        >
          <BellRing size={18} color={COLORS.primaryDark} />
          <Text style={styles.upiBannerText}>
            {upiPendingCount} UPI transaction draft(s) awaiting confirmation. Tap to review.
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.greetingRow}>
        <View>
          <Text style={styles.greeting}>Hello, {user?.name ?? 'there'}</Text>
          <Text style={styles.greetingSub}>Your personal finance snapshot</Text>
        </View>
        <Badge
          label={`${data?.accountCount ?? 0} ${
            (data?.accountCount ?? 0) === 1 ? 'Account' : 'Accounts'
          }`}
          tone="primary"
        />
      </View>

      <Card style={styles.heroCard}>
        <Text style={styles.heroLabel}>Total Available Balance</Text>
        <Text style={styles.heroBalance}>
          {formatCurrency(data?.totalAvailableBalance ?? 0, true)}
        </Text>

        <View style={styles.quickActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              navigation.navigate('TransactionForm', { initialType: 'EXPENSE' })
            }
            style={({ pressed }) => [
              styles.quickBtn,
              styles.quickExpenseBtn,
              pressed && styles.pressed,
            ]}
          >
            <ArrowUpRight size={17} color={COLORS.expense} />
            <Text style={[styles.quickBtnText, { color: COLORS.expense }]}>
              Quick Add Expense
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              navigation.navigate('TransactionForm', { initialType: 'INCOME' })
            }
            style={({ pressed }) => [
              styles.quickBtn,
              styles.quickIncomeBtn,
              pressed && styles.pressed,
            ]}
          >
            <ArrowDownLeft size={17} color={COLORS.income} />
            <Text style={[styles.quickBtnText, { color: COLORS.income }]}>
              Quick Add Income
            </Text>
          </Pressable>
        </View>
      </Card>

      <View style={styles.hubStrip}>
        <Pressable
          style={styles.hubTile}
          onPress={() => navigation.navigate('Reports')}
        >
          <BarChart2 size={18} color={COLORS.primary} />
          <Text style={styles.hubTileText}>Reports</Text>
        </Pressable>
        <Pressable
          style={styles.hubTile}
          onPress={() => navigation.navigate('Insights')}
        >
          <Sparkles size={18} color={COLORS.primary} />
          <Text style={styles.hubTileText}>Insights</Text>
        </Pressable>
        <Pressable
          style={styles.hubTile}
          onPress={() => navigation.navigate('StatementImport')}
        >
          <FileSpreadsheet size={18} color={COLORS.primary} />
          <Text style={styles.hubTileText}>Import</Text>
        </Pressable>
        <Pressable
          style={styles.hubTile}
          onPress={() => navigation.navigate('MoreHub')}
        >
          <LayoutGrid size={18} color={COLORS.primary} />
          <Text style={styles.hubTileText}>All Tools</Text>
        </Pressable>
      </View>

      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Monthly Income</Text>
          <Text style={[styles.kpiValue, { color: COLORS.income }]}>
            {formatCurrency(data?.monthlyIncome ?? 0)}
          </Text>
        </Card>

        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Monthly Expenses</Text>
          <Text style={[styles.kpiValue, { color: COLORS.expense }]}>
            {formatCurrency(data?.monthlyExpenses ?? 0)}
          </Text>
        </Card>
      </View>

      <Card style={styles.netCalcCard}>
        <View>
          <Text style={styles.kpiLabel}>Net Calculation This Month (Income - Spent)</Text>
          <Text
            style={[
              styles.netCalcValue,
              {
                color:
                  (data?.netSavings ?? 0) < 0 ? COLORS.expense : COLORS.income,
              },
            ]}
          >
            {formatCurrency(data?.netSavings ?? 0, true)}
          </Text>
        </View>
        <Badge
          label={(data?.netSavings ?? 0) >= 0 ? 'Remaining' : 'Deficit'}
          tone={(data?.netSavings ?? 0) >= 0 ? 'income' : 'expense'}
        />
      </Card>

      <Card>
        <View style={styles.budgetRow}>
          <View>
            <Text style={styles.kpiLabel}>Remaining Monthly Budget</Text>
            <Text
              style={[
                styles.budgetRemaining,
                {
                  color:
                    (data?.remainingMonthlyBudget ?? 0) < 0
                      ? COLORS.expense
                      : COLORS.textPrimary,
                },
              ]}
            >
              {data?.remainingMonthlyBudget !== null &&
              data?.remainingMonthlyBudget !== undefined
                ? formatCurrency(data.remainingMonthlyBudget, true)
                : 'Not configured'}
            </Text>
          </View>
          <Pressable onPress={() => navigation.navigate('BudgetsTab')}>
            <Text style={styles.linkText}>Manage</Text>
          </Pressable>
        </View>

        {data?.overallBudget ? (
          <View style={styles.budgetBarWrap}>
            <View style={styles.budgetTrack}>
              <View
                style={[
                  styles.budgetFill,
                  {
                    width: `${Math.min(100, Math.max(0, data.overallBudget.utilizationPercent))}%`,
                    backgroundColor:
                      data.overallBudget.alertLevel === 'EXCEEDED'
                        ? COLORS.expense
                        : data.overallBudget.alertLevel === 'APPROACHING'
                          ? COLORS.warning
                          : COLORS.primary,
                  },
                ]}
              />
            </View>
            <Text style={styles.budgetMeta}>
              {formatCurrency(data.overallBudget.spentAmount)} spent of{' '}
              {formatCurrency(data.overallBudget.effectiveLimitAmount)} (
              {data.overallBudget.utilizationPercent.toFixed(1)}%)
            </Text>
          </View>
        ) : null}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Income vs Expense</Text>
        <Text style={styles.cardSubtitle}>6-month cashflow comparison</Text>
        <IncomeExpenseChart data={data?.incomeVsExpenseSeries ?? []} />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Category Expense Breakdown</Text>
        <Text style={styles.cardSubtitle}>Current month distribution</Text>
        <CategoryBreakdownChart items={data?.categoryBreakdown ?? []} />
      </Card>

      <CounterpartySummaryCard
        title="Who Gave You Money"
        subtitle="Salary & incoming payments this month"
        items={data?.incomeSources ?? []}
        amountColor={COLORS.income}
        emptyText="Incoming salary and UPI credits will summarize automatically here."
      />

      <CounterpartySummaryCard
        title="Where You Spent"
        subtitle="Top merchants & recipients this month"
        items={data?.expenseMerchants ?? []}
        amountColor={COLORS.expense}
        emptyText="Expenses paid via UPI, bank SMS, or manual entry will appear here."
      />

      <Card>
        <View style={styles.sectionHeader}>
          <Text style={styles.cardTitle}>Recent Transactions</Text>
          <Pressable onPress={() => navigation.navigate('TransactionsTab')}>
            <Text style={styles.linkText}>See All</Text>
          </Pressable>
        </View>

        {(data?.recentTransactions ?? []).length === 0 ? (
          <EmptyState
            title="No transactions yet"
            message="Record your first income or expense to populate your financial dashboard."
            actionLabel="Add Transaction"
            onAction={() => navigation.navigate('TransactionForm', {})}
          />
        ) : (
          <View style={styles.recentList}>
            {data!.recentTransactions.map((tx, idx) => (
              <Pressable
                key={tx.id}
                onPress={() =>
                  navigation.navigate('TransactionDetail', { transactionId: tx.id })
                }
                style={[
                  styles.txRow,
                  idx < data!.recentTransactions.length - 1 && styles.txDivider,
                ]}
              >
                <CategoryIcon
                  icon={tx.category?.icon ?? 'arrow-left-right'}
                  color={tx.category?.color ?? COLORS.primary}
                />
                <View style={styles.txInfo}>
                  <Text style={styles.txTitle} numberOfLines={1}>
                    {tx.title}
                  </Text>
                  <Text style={styles.txMeta} numberOfLines={1}>
                    {tx.category?.name ??
                      (tx.transferAccount
                        ? `Transfer -> ${tx.transferAccount.name}`
                        : 'Transfer')}{' '}
                    · {tx.account.name} · {formatShortDate(tx.transactionDate)}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.txAmount,
                    {
                      color:
                        tx.type === 'INCOME'
                          ? COLORS.income
                          : tx.type === 'TRANSFER'
                            ? COLORS.primaryDark
                            : COLORS.expense,
                    },
                  ]}
                >
                  {formatSignedCurrency(tx.amount, tx.type)}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </Card>
    </ScrollView>
  );
}

function CounterpartySummaryCard({
  title,
  subtitle,
  items,
  amountColor,
  emptyText,
}: {
  title: string;
  subtitle: string;
  items: CounterpartySummaryPoint[];
  amountColor: string;
  emptyText: string;
}): React.JSX.Element {
  return (
    <Card>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardSubtitle}>{subtitle}</Text>
      {items.length === 0 ? (
        <Text style={styles.emptySummaryText}>{emptyText}</Text>
      ) : (
        <View style={styles.summaryList}>
          {items.slice(0, 6).map((item, idx) => (
            <View
              key={`${item.label}-${idx}`}
              style={[
                styles.summaryRow,
                idx < Math.min(items.length, 6) - 1 && styles.txDivider,
              ]}
            >
              <View style={styles.txInfo}>
                <Text style={styles.txTitle} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text style={styles.txMeta}>
                  {item.count} {item.count === 1 ? 'transaction' : 'transactions'} ·{' '}
                  {item.percentage.toFixed(1)}%
                </Text>
              </View>
              <Text style={[styles.txAmount, { color: amountColor }]}>
                {formatCurrency(item.amount, true)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Card>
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
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.warningTint,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.warning,
  },
  upiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.primaryTint,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  upiBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  greeting: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  greetingSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  heroCard: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primaryTint,
  },
  heroBalance: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.white,
    marginTop: SPACING.xxs,
  },
  quickActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.xs,
  },
  quickExpenseBtn: {
    backgroundColor: COLORS.white,
  },
  quickIncomeBtn: {
    backgroundColor: COLORS.white,
  },
  quickBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  hubStrip: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  hubTile: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.sm,
    alignItems: 'center',
    gap: 4,
  },
  hubTileText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pressed: {
    opacity: 0.85,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  kpiCard: {
    flex: 1,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: SPACING.xxs,
  },
  netCalcCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  netCalcValue: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2,
  },
  summaryList: {
    marginTop: SPACING.xxs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  emptySummaryText: {
    fontSize: 13,
    color: COLORS.textMuted,
  },
  budgetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  budgetRemaining: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 2,
  },
  linkText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  budgetBarWrap: {
    marginTop: SPACING.sm,
  },
  budgetTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 4,
    overflow: 'hidden',
  },
  budgetFill: {
    height: 8,
    borderRadius: 4,
  },
  budgetMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 6,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    marginBottom: SPACING.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  recentList: {
    marginTop: SPACING.xxs,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  txDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  txInfo: {
    flex: 1,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  txMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
});
