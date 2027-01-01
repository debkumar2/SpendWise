import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { analyticsApi, budgetsApi } from '../../api/endpoints';
import { reportsApi } from '../../api/phase3Endpoints';
import { queryKeys } from '../../api/queryKeys';
import { CategoryBreakdownChart } from '../../components/charts/CategoryBreakdownChart';
import { ExpenseLineChart } from '../../components/charts/ExpenseLineChart';
import { IncomeExpenseChart } from '../../components/charts/IncomeExpenseChart';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency, toIsoDateInput } from '../../utils/format';

type RangePreset = '1M' | '3M' | '6M' | 'CUSTOM';

export function AnalyticsScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [preset, setPreset] = useState<RangePreset>('6M');
  const [granularity, setGranularity] = useState<'month' | 'day'>('month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const range = useMemo(() => {
    const now = new Date();
    const endDate = toIsoDateInput(now);
    if (preset === '1M') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startDate: toIsoDateInput(start), endDate };
    }
    if (preset === '3M') {
      const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      return { startDate: toIsoDateInput(start), endDate };
    }
    if (preset === 'CUSTOM') {
      return {
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(customStart.trim())
          ? customStart.trim()
          : undefined,
        endDate: /^\d{4}-\d{2}-\d{2}$/.test(customEnd.trim())
          ? customEnd.trim()
          : undefined,
      };
    }
    const start6m = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    return { startDate: toIsoDateInput(start6m), endDate };
  }, [customEnd, customStart, preset]);

  const queryParams = useMemo(
    () => ({
      startDate: range.startDate,
      endDate: range.endDate,
      granularity,
    }),
    [granularity, range.endDate, range.startDate],
  );

  const analyticsQuery = useQuery({
    queryKey: queryKeys.analytics(queryParams),
    queryFn: () => analyticsApi.overview(queryParams),
  });

  const budgetsQuery = useQuery({
    queryKey: queryKeys.budgets(),
    queryFn: () => budgetsApi.summary(),
  });

  const monthlyReportQuery = useQuery({
    queryKey: queryKeys.monthlyReport(),
    queryFn: () => reportsApi.monthly(),
  });

  if (analyticsQuery.isLoading) {
    return <LoadingState message="Calculating analytics..." />;
  }

  const errorMessage =
    analyticsQuery.error instanceof ApiClientError
      ? analyticsQuery.error.message
      : analyticsQuery.error instanceof Error
        ? analyticsQuery.error.message
        : null;

  const data = analyticsQuery.data;
  const linePoints = (data?.monthlySummary ?? []).map((m) => ({
    label: m.label.split(' ')[0] ?? m.label,
    expense: m.expense,
    savings: m.net,
  }));
  const dailyTrendPoints = (monthlyReportQuery.data?.dailyTrends ?? []).map((d) => ({
    label: d.label,
    expense: d.expense,
  }));

  const travelPoint = data?.categorySpending.find(
    (c) => c.categoryName.toLowerCase() === 'travel',
  );
  const personalPoint = data?.categorySpending.find(
    (c) => c.categoryName.toLowerCase() === 'personal',
  );
  const budgetList = [
    ...(budgetsQuery.data?.overallBudget ? [budgetsQuery.data.overallBudget] : []),
    ...(budgetsQuery.data?.categoryBudgets ?? []),
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={analyticsQuery.isRefetching}
          onRefresh={() => {
            analyticsQuery.refetch().catch(() => undefined);
            budgetsQuery.refetch().catch(() => undefined);
            monthlyReportQuery.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.topLinks}>
        <PrimaryButton
          label="Financial Reports & Export"
          onPress={() => navigation.navigate('Reports')}
          style={styles.topLinkBtn}
        />
        <PrimaryButton
          label="Insights"
          variant="secondary"
          onPress={() => navigation.navigate('Insights')}
          style={styles.topLinkBtn}
        />
      </View>

      <View style={styles.filterRow}>
        {(
          [
            ['1M', 'This Month'],
            ['3M', '3 Months'],
            ['6M', '6 Months'],
            ['CUSTOM', 'Custom'],
          ] as const
        ).map(([key, label]) => {
          const active = preset === key;
          return (
            <Pressable
              key={key}
              onPress={() => {
                setPreset(key);
                if (key === '1M') {
                  setGranularity('day');
                } else if (key !== 'CUSTOM') {
                  setGranularity('month');
                }
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.filterRow}>
        {(['month', 'day'] as const).map((g) => {
          const active = granularity === g;
          return (
            <Pressable
              key={g}
              onPress={() => setGranularity(g)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {g === 'month' ? 'Monthly View' : 'Daily View'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {preset === 'CUSTOM' ? (
        <View style={styles.customDateRow}>
          <TextInput
            value={customStart}
            onChangeText={setCustomStart}
            placeholder="Start YYYY-MM-DD"
            placeholderTextColor={COLORS.textMuted}
            style={styles.dateInput}
          />
          <TextInput
            value={customEnd}
            onChangeText={setCustomEnd}
            placeholder="End YYYY-MM-DD"
            placeholderTextColor={COLORS.textMuted}
            style={styles.dateInput}
          />
        </View>
      ) : null}

      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => analyticsQuery.refetch()} />
      ) : null}

      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Total Income</Text>
          <Text style={[styles.kpiValue, { color: COLORS.income }]}>
            {formatCurrency(data?.totals.income ?? 0)}
          </Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Total Expense</Text>
          <Text style={[styles.kpiValue, { color: COLORS.expense }]}>
            {formatCurrency(data?.totals.expense ?? 0)}
          </Text>
        </Card>
      </View>

      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Net Savings</Text>
          <Text
            style={[
              styles.kpiValue,
              {
                color:
                  (data?.totals.net ?? 0) >= 0 ? COLORS.primaryDark : COLORS.expense,
              },
            ]}
          >
            {formatCurrency(data?.totals.net ?? 0)}
          </Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Savings Rate</Text>
          <Text style={styles.kpiValue}>
            {(data?.totals.savingsRatePercent ?? 0).toFixed(1)}%
          </Text>
        </Card>
      </View>

      <Card>
        <Text style={styles.cardTitle}>Income vs Expense Overview</Text>
        <Text style={styles.cardSub}>
          {data?.totals.transactionCount ?? 0} transactions in selected range
        </Text>
        <IncomeExpenseChart data={data?.incomeVsExpenseSeries ?? []} />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Monthly Expense & Savings Trend</Text>
        <Text style={styles.cardSub}>Line comparison over selected months</Text>
        <ExpenseLineChart
          data={linePoints}
          showSavingsLine
          emptyMessage="Add transactions across multiple months to plot monthly trends."
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Current Month Daily Spending Trend</Text>
        <Text style={styles.cardSub}>Day-by-day expense velocity (Asia/Kolkata)</Text>
        <ExpenseLineChart
          data={dailyTrendPoints}
          emptyMessage="Record multiple expenses this month to view daily spending trends."
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Expense Distribution by Category</Text>
        <Text style={styles.cardSub}>Category share of total spending</Text>
        <CategoryBreakdownChart items={data?.categorySpending ?? []} />
      </Card>

      <View style={styles.kpiGrid}>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Travel Spending Analysis</Text>
          <Text style={styles.kpiValue}>
            {formatCurrency(travelPoint?.amount ?? 0)}
          </Text>
          <Text style={styles.cardSub}>
            {(travelPoint?.percentage ?? 0).toFixed(1)}% of expenses
          </Text>
        </Card>
        <Card style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Personal Spending Analysis</Text>
          <Text style={styles.kpiValue}>
            {formatCurrency(personalPoint?.amount ?? 0)}
          </Text>
          <Text style={styles.cardSub}>
            {(personalPoint?.percentage ?? 0).toFixed(1)}% of expenses
          </Text>
        </Card>
      </View>

      <Card>
        <Text style={styles.cardTitle}>Budget Utilization</Text>
        <Text style={styles.cardSub}>Current month spending vs configured budgets</Text>
        {budgetList.length === 0 ? (
          <EmptyState
            title="No budgets configured"
            message="Configure monthly budgets to track utilization here."
          />
        ) : (
          <View style={styles.summaryList}>
            {budgetList.map((b) => (
              <View key={b.id} style={styles.utilRow}>
                <View style={styles.utilLabelRow}>
                  <Text style={styles.monthName}>{b.categoryName ?? 'Overall'}</Text>
                  <Badge
                    label={`${b.utilizationPercent.toFixed(0)}%`}
                    tone={
                      b.alertLevel === 'EXCEEDED'
                        ? 'expense'
                        : b.alertLevel === 'APPROACHING'
                          ? 'warning'
                          : 'income'
                    }
                  />
                </View>
                <View style={styles.utilTrack}>
                  <View
                    style={[
                      styles.utilFill,
                      {
                        width: `${Math.min(100, Math.max(0, b.utilizationPercent))}%`,
                        backgroundColor:
                          b.alertLevel === 'EXCEEDED'
                            ? COLORS.expense
                            : b.alertLevel === 'APPROACHING'
                              ? COLORS.warning
                              : COLORS.primary,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Monthly Spending Summary</Text>
        <Text style={styles.cardSub}>
          Income, expenses, and net savings breakdown
        </Text>

        {(data?.monthlySummary ?? []).length === 0 ? (
          <EmptyState
            title="No monthly data in range"
            message="Adjust your date range or record transactions to see monthly summaries."
          />
        ) : (
          <View style={styles.summaryList}>
            {data!.monthlySummary.map((item, idx) => (
              <View
                key={item.monthKey}
                style={[
                  styles.summaryRow,
                  idx < data!.monthlySummary.length - 1 && styles.divider,
                ]}
              >
                <Text style={styles.monthName}>{item.label}</Text>
                <View style={styles.summaryNums}>
                  <Text style={[styles.numText, { color: COLORS.income }]}>
                    +{formatCurrency(item.income)}
                  </Text>
                  <Text style={[styles.numText, { color: COLORS.expense }]}>
                    -{formatCurrency(item.expense)}
                  </Text>
                  <Text style={styles.netText}>
                    Net {formatCurrency(item.net)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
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
  topLinks: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  topLinkBtn: {
    flex: 1,
    minHeight: 42,
  },
  filterRow: {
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
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  cardSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    marginBottom: SPACING.sm,
  },
  utilRow: {
    gap: 6,
    marginBottom: SPACING.sm,
  },
  utilLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  utilTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceMuted,
    overflow: 'hidden',
  },
  utilFill: {
    height: 8,
    borderRadius: 4,
  },
  summaryList: {
    gap: SPACING.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  monthName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  summaryNums: {
    alignItems: 'flex-end',
    gap: 2,
  },
  numText: {
    fontSize: 12,
    fontWeight: '700',
  },
  netText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
