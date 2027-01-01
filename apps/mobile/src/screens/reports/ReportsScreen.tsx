import type { TransactionType } from '@spendwise/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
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
import { filesBridge } from '../../native/files';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency, toIsoDateInput } from '../../utils/format';

type ReportTab = 'monthly' | 'quarterly' | 'yearly' | 'custom';

function formatDeltaLabel(pct: number | null, label: string): string {
  if (pct === null) return `${label}: No prior period baseline`;
  const sign = pct > 0 ? '+' : '';
  return `${label}: ${sign}${pct.toFixed(1)}% vs prior period`;
}

export function ReportsScreen(): React.JSX.Element {
  const now = new Date();
  const [tab, setTab] = useState<ReportTab>('monthly');
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [year, setYear] = useState(now.getUTCFullYear());
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(
    (Math.floor(now.getUTCMonth() / 3) + 1) as 1 | 2 | 3 | 4,
  );
  const [startDate, setStartDate] = useState(
    toIsoDateInput(new Date(now.getFullYear(), now.getMonth(), 1)),
  );
  const [endDate, setEndDate] = useState(toIsoDateInput(now));
  const [customType, setCustomType] = useState<TransactionType | undefined>(undefined);
  const [customCategoryId, setCustomCategoryId] = useState<string | undefined>(undefined);
  const [customAccountId, setCustomAccountId] = useState<string | undefined>(undefined);
  const [exporting, setExporting] = useState<'pdf' | 'xlsx' | null>(null);

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
    enabled: tab === 'custom',
  });
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
    enabled: tab === 'custom',
  });

  const customQueryObj = useMemo(
    () => ({
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(startDate.trim())
        ? startDate.trim()
        : undefined,
      endDate: /^\d{4}-\d{2}-\d{2}$/.test(endDate.trim()) ? endDate.trim() : undefined,
      type: customType,
      categoryId: customCategoryId,
      accountId: customAccountId,
    }),
    [customAccountId, customCategoryId, customType, endDate, startDate],
  );

  const monthlyQuery = useQuery({
    queryKey: queryKeys.monthlyReport(month, year),
    queryFn: () => reportsApi.monthly(month, year),
    enabled: tab === 'monthly',
  });
  const quarterlyQuery = useQuery({
    queryKey: queryKeys.quarterlyReport(quarter, year),
    queryFn: () => reportsApi.quarterly(quarter, year),
    enabled: tab === 'quarterly',
  });
  const yearlyQuery = useQuery({
    queryKey: queryKeys.yearlyReport(year),
    queryFn: () => reportsApi.yearly(year),
    enabled: tab === 'yearly',
  });
  const customQuery = useQuery({
    queryKey: queryKeys.customReport(customQueryObj),
    queryFn: () => reportsApi.custom(customQueryObj),
    enabled: tab === 'custom',
  });

  const activeQuery =
    tab === 'monthly'
      ? monthlyQuery
      : tab === 'quarterly'
        ? quarterlyQuery
        : tab === 'yearly'
          ? yearlyQuery
          : customQuery;

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    setMonth(d.getUTCMonth() + 1);
    setYear(d.getUTCFullYear());
  };

  const handleExport = async (format: 'pdf' | 'xlsx') => {
    setExporting(format);
    try {
      const base64 = await reportsApi.downloadExportBase64(format, {
        periodType: tab,
        month: tab === 'monthly' ? month : undefined,
        quarter: tab === 'quarterly' ? quarter : undefined,
        year: tab !== 'custom' ? year : undefined,
        startDate: tab === 'custom' ? customQueryObj.startDate : undefined,
        endDate: tab === 'custom' ? customQueryObj.endDate : undefined,
        type: tab === 'custom' ? customType : undefined,
        categoryId: tab === 'custom' ? customCategoryId : undefined,
        accountId: tab === 'custom' ? customAccountId : undefined,
      });

      const mimeType =
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const fileName = `spendwise-${tab}-${year}.${format}`;

      Alert.alert('Export Ready', `Choose how to export ${fileName}`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save to Device',
          onPress: () => {
            filesBridge
              .saveBase64File(fileName, mimeType, base64)
              .then((saved) => {
                if (saved) Alert.alert('Saved', `${fileName} saved to your device.`);
              })
              .catch((err) =>
                Alert.alert('Save Error', err instanceof Error ? err.message : 'Failed to save'),
              );
          },
        },
        {
          text: 'Share',
          onPress: () => {
            filesBridge
              .shareBase64File(fileName, mimeType, base64)
              .catch((err) =>
                Alert.alert('Share Error', err instanceof Error ? err.message : 'Failed to share'),
              );
          },
        },
      ]);
    } catch (error) {
      Alert.alert(
        'Export Failed',
        error instanceof ApiClientError ? error.message : 'Unable to export report',
      );
    } finally {
      setExporting(null);
    }
  };

  const errorMessage =
    activeQuery.error instanceof ApiClientError
      ? activeQuery.error.message
      : activeQuery.error instanceof Error
        ? activeQuery.error.message
        : null;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={activeQuery.isRefetching}
          onRefresh={() => {
            activeQuery.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.tabRow}>
        {(
          [
            ['monthly', 'Monthly'],
            ['quarterly', 'Quarterly'],
            ['yearly', 'Yearly'],
            ['custom', 'Custom'],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => setTab(key)}
            style={[styles.tabChip, tab === key && styles.tabChipActive]}
          >
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'monthly' ? (
        <Card style={styles.switcher}>
          <Pressable onPress={() => shiftMonth(-1)} style={styles.arrow}>
            <ChevronLeft size={20} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.periodText}>
            {monthlyQuery.data?.periodLabel ?? `${String(month).padStart(2, '0')}/${year}`}
          </Text>
          <Pressable onPress={() => shiftMonth(1)} style={styles.arrow}>
            <ChevronRight size={20} color={COLORS.textPrimary} />
          </Pressable>
        </Card>
      ) : null}

      {tab === 'quarterly' ? (
        <Card style={styles.quarterCard}>
          <View style={styles.switcherInline}>
            <Pressable onPress={() => setYear((y) => y - 1)} style={styles.arrow}>
              <ChevronLeft size={20} color={COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.periodText}>{year}</Text>
            <Pressable onPress={() => setYear((y) => y + 1)} style={styles.arrow}>
              <ChevronRight size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>
          <View style={styles.tabRow}>
            {([1, 2, 3, 4] as const).map((q) => (
              <Pressable
                key={q}
                onPress={() => setQuarter(q)}
                style={[styles.tabChip, quarter === q && styles.tabChipActive]}
              >
                <Text style={[styles.tabText, quarter === q && styles.tabTextActive]}>
                  Q{q}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      {tab === 'yearly' ? (
        <Card style={styles.switcher}>
          <Pressable onPress={() => setYear((y) => y - 1)} style={styles.arrow}>
            <ChevronLeft size={20} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.periodText}>Year {year}</Text>
          <Pressable onPress={() => setYear((y) => y + 1)} style={styles.arrow}>
            <ChevronRight size={20} color={COLORS.textPrimary} />
          </Pressable>
        </Card>
      ) : null}

      {tab === 'custom' ? (
        <Card style={styles.customBox}>
          <Text style={styles.cardTitle}>Custom Report Filters</Text>
          <View style={styles.dateRow}>
            <TextInput
              value={startDate}
              onChangeText={setStartDate}
              placeholder="Start YYYY-MM-DD"
              placeholderTextColor={COLORS.textMuted}
              style={styles.dateInput}
            />
            <TextInput
              value={endDate}
              onChangeText={setEndDate}
              placeholder="End YYYY-MM-DD"
              placeholderTextColor={COLORS.textMuted}
              style={styles.dateInput}
            />
          </View>
          <View style={styles.chipWrap}>
            {(['EXPENSE', 'INCOME', 'TRANSFER'] as const).map((t) => (
              <Pressable
                key={t}
                onPress={() => setCustomType((prev) => (prev === t ? undefined : t))}
                style={[styles.smallChip, customType === t && styles.tabChipActive]}
              >
                <Text style={styles.smallChipText}>{t}</Text>
              </Pressable>
            ))}
            {(accountsQuery.data?.items ?? []).map((acc) => (
              <Pressable
                key={acc.id}
                onPress={() =>
                  setCustomAccountId((prev) => (prev === acc.id ? undefined : acc.id))
                }
                style={[styles.smallChip, customAccountId === acc.id && styles.tabChipActive]}
              >
                <Text style={styles.smallChipText}>{acc.name}</Text>
              </Pressable>
            ))}
            {(categoriesQuery.data?.items ?? []).slice(0, 10).map((cat) => (
              <Pressable
                key={cat.id}
                onPress={() =>
                  setCustomCategoryId((prev) => (prev === cat.id ? undefined : cat.id))
                }
                style={[styles.smallChip, customCategoryId === cat.id && styles.tabChipActive]}
              >
                <Text style={styles.smallChipText}>{cat.name}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}

      <View style={styles.exportRow}>
        <PrimaryButton
          label={exporting === 'pdf' ? 'Exporting PDF...' : 'Export PDF'}
          loading={exporting === 'pdf'}
          onPress={() => handleExport('pdf')}
          style={styles.exportBtn}
        />
        <PrimaryButton
          label={exporting === 'xlsx' ? 'Exporting Excel...' : 'Export Excel'}
          variant="secondary"
          loading={exporting === 'xlsx'}
          onPress={() => handleExport('xlsx')}
          style={styles.exportBtn}
        />
      </View>

      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => activeQuery.refetch()} />
      ) : null}

      {activeQuery.isLoading ? (
        <LoadingState message="Generating report..." />
      ) : null}

      {tab === 'monthly' && monthlyQuery.data ? (
        <>
          <SummaryTotalsGrid
            income={monthlyQuery.data.totals.income}
            expenses={monthlyQuery.data.totals.expenses}
            savings={monthlyQuery.data.totals.savings}
            count={monthlyQuery.data.totals.transactionCount}
          />
          <Card>
            <View style={styles.balancePair}>
              <View>
                <Text style={styles.mutedLabel}>Opening Balance</Text>
                <Text style={styles.balanceNum}>
                  {formatCurrency(monthlyQuery.data.totals.openingBalance, true)}
                </Text>
              </View>
              <View>
                <Text style={styles.mutedLabel}>Closing Balance</Text>
                <Text style={styles.balanceNum}>
                  {formatCurrency(monthlyQuery.data.totals.closingBalance, true)}
                </Text>
              </View>
            </View>
            <Text style={styles.deltaText}>
              {formatDeltaLabel(
                monthlyQuery.data.previousMonthComparison.expenseChangePercent,
                'Expenses',
              )}
            </Text>
            <Text style={styles.deltaText}>
              {formatDeltaLabel(
                monthlyQuery.data.previousMonthComparison.incomeChangePercent,
                'Income',
              )}
            </Text>
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Income vs Previous Month</Text>
            <IncomeExpenseChart data={monthlyQuery.data.incomeVsExpenseSeries} />
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Daily Spending Trend (IST)</Text>
            <ExpenseLineChart
              data={monthlyQuery.data.dailyTrends.map((d) => ({
                label: d.label,
                expense: d.expense,
              }))}
            />
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Category Breakdown</Text>
            <CategoryBreakdownChart items={monthlyQuery.data.categoryBreakdown} />
          </Card>
        </>
      ) : null}

      {tab === 'quarterly' && quarterlyQuery.data ? (
        <>
          <SummaryTotalsGrid
            income={quarterlyQuery.data.totals.income}
            expenses={quarterlyQuery.data.totals.expenses}
            savings={quarterlyQuery.data.totals.savings}
            count={quarterlyQuery.data.totals.transactionCount}
          />
          <Card>
            <Text style={styles.cardTitle}>Previous Quarter Comparison</Text>
            <Text style={styles.deltaText}>
              {formatDeltaLabel(
                quarterlyQuery.data.previousQuarterComparison.expenseChangePercent,
                'Quarterly Expenses',
              )}
            </Text>
            <Text style={styles.deltaText}>
              {formatDeltaLabel(
                quarterlyQuery.data.previousQuarterComparison.savingsChangePercent,
                'Quarterly Savings',
              )}
            </Text>
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Monthly Breakdown in Q{quarterlyQuery.data.quarter}</Text>
            {quarterlyQuery.data.monthlyComparison.map((m) => (
              <View key={m.monthKey} style={styles.monthRow}>
                <Text style={styles.monthName}>{m.label}</Text>
                <Text style={styles.monthVals}>
                  +{formatCurrency(m.income)} / -{formatCurrency(m.expense)} (Net {formatCurrency(m.net)})
                </Text>
              </View>
            ))}
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Category Breakdown</Text>
            <CategoryBreakdownChart items={quarterlyQuery.data.categoryBreakdown} />
          </Card>
        </>
      ) : null}

      {tab === 'yearly' && yearlyQuery.data ? (
        <>
          <SummaryTotalsGrid
            income={yearlyQuery.data.totals.income}
            expenses={yearlyQuery.data.totals.expenses}
            savings={yearlyQuery.data.totals.savings}
            count={yearlyQuery.data.totals.transactionCount}
          />
          <Card>
            <Text style={styles.cardTitle}>Annual Highlights ({yearlyQuery.data.year})</Text>
            <Text style={styles.deltaText}>
              {formatDeltaLabel(
                yearlyQuery.data.previousYearComparison.expenseChangePercent,
                'Year-over-Year Expenses',
              )}
            </Text>
            {yearlyQuery.data.highestSpendingMonth ? (
              <View style={styles.badgeRow}>
                <Badge
                  label={`Highest Month: ${yearlyQuery.data.highestSpendingMonth.label} (${formatCurrency(yearlyQuery.data.highestSpendingMonth.expense)})`}
                  tone="expense"
                />
              </View>
            ) : null}
            {yearlyQuery.data.lowestSpendingMonth ? (
              <View style={styles.badgeRow}>
                <Badge
                  label={`Lowest Month: ${yearlyQuery.data.lowestSpendingMonth.label} (${formatCurrency(yearlyQuery.data.lowestSpendingMonth.expense)})`}
                  tone="income"
                />
              </View>
            ) : null}
          </Card>
          <Card>
            <Text style={styles.cardTitle}>12-Month Expense & Savings Curve</Text>
            <ExpenseLineChart
              showSavingsLine
              data={yearlyQuery.data.monthlyComparison.map((m) => ({
                label: m.label.split(' ')[0] ?? m.label,
                expense: m.expense,
                savings: m.net,
              }))}
            />
          </Card>
          <Card>
            <Text style={styles.cardTitle}>Top Spending Categories</Text>
            <CategoryBreakdownChart items={yearlyQuery.data.topSpendingCategories} />
          </Card>
        </>
      ) : null}

      {tab === 'custom' && customQuery.data ? (
        <>
          <SummaryTotalsGrid
            income={customQuery.data.totals.income}
            expenses={customQuery.data.totals.expenses}
            savings={customQuery.data.totals.savings}
            count={customQuery.data.totals.transactionCount}
          />
          {customQuery.data.transactions.length === 0 ? (
            <EmptyState
              title="No matching custom report records"
              message="Try widening the date range or clearing category/account filters."
            />
          ) : (
            <Card>
              <Text style={styles.cardTitle}>Category Breakdown</Text>
              <CategoryBreakdownChart items={customQuery.data.categoryBreakdown} />
            </Card>
          )}
        </>
      ) : null}

      <View style={styles.footerNoteRow}>
        <Download size={14} color={COLORS.textMuted} />
        <Text style={styles.footerNote}>
          All report boundaries calculated in Asia/Kolkata (IST); internal transfers excluded from income & expenses.
        </Text>
      </View>
    </ScrollView>
  );
}

function SummaryTotalsGrid({
  income,
  expenses,
  savings,
  count,
}: {
  income: number;
  expenses: number;
  savings: number;
  count: number;
}): React.JSX.Element {
  return (
    <View style={styles.kpiRow}>
      <Card style={styles.kpiBox}>
        <Text style={styles.mutedLabel}>Income</Text>
        <Text style={[styles.kpiVal, { color: COLORS.income }]}>
          {formatCurrency(income)}
        </Text>
        <Text style={styles.countNote}>{count} entries</Text>
      </Card>
      <Card style={styles.kpiBox}>
        <Text style={styles.mutedLabel}>Expenses</Text>
        <Text style={[styles.kpiVal, { color: COLORS.expense }]}>
          {formatCurrency(expenses)}
        </Text>
      </Card>
      <Card style={styles.kpiBox}>
        <Text style={styles.mutedLabel}>Savings</Text>
        <Text
          style={[
            styles.kpiVal,
            { color: savings >= 0 ? COLORS.primaryDark : COLORS.expense },
          ]}
        >
          {formatCurrency(savings)}
        </Text>
      </Card>
    </View>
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
  tabRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  tabChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  tabChipActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
  },
  switcherInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  quarterCard: {
    paddingVertical: SPACING.sm,
  },
  arrow: {
    padding: SPACING.xs,
  },
  periodText: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  customBox: {
    gap: SPACING.sm,
  },
  dateRow: {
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  smallChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  smallChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  exportRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  exportBtn: {
    flex: 1,
    minHeight: 44,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  kpiBox: {
    flex: 1,
    padding: SPACING.sm,
  },
  mutedLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  kpiVal: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  countNote: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  balancePair: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  balanceNum: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  deltaText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  monthRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  monthName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  monthVals: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  badgeRow: {
    marginTop: SPACING.xs,
    alignItems: 'flex-start',
  },
  footerNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.xs,
  },
  footerNote: {
    flex: 1,
    fontSize: 11,
    color: COLORS.textMuted,
  },
});
