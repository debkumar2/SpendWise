import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BudgetDto, BudgetPeriodType } from '@spendwise/shared';
import { getKolkataParts } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  History,
  Trash2,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { budgetsApi } from '../../api/endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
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
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency } from '../../utils/format';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function BudgetsScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const kolkataNow = getKolkataParts(new Date());
  const [periodType, setPeriodType] = useState<BudgetPeriodType>('MONTHLY');
  const [month, setMonth] = useState(kolkataNow.month);
  const [year, setYear] = useState(kolkataNow.year);
  const [quarter, setQuarter] = useState<number>(kolkataNow.quarter);
  const [showHistory, setShowHistory] = useState(false);

  const budgetsQuery = useQuery({
    queryKey: queryKeys.budgets(month, year, periodType, quarter),
    queryFn: () => budgetsApi.summary(month, year, periodType, quarter),
  });

  const historyQuery = useQuery({
    queryKey: queryKeys.budgetHistory,
    queryFn: budgetsApi.history,
    enabled: showHistory,
  });

  const deleteMutation = useMutation({
    mutationFn: (budgetId: string) => budgetsApi.remove(budgetId),
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
    },
    onError: (error) => {
      Alert.alert(
        'Delete Failed',
        error instanceof ApiClientError ? error.message : 'Unable to delete budget',
      );
    },
  });

  const confirmDeleteBudget = (budgetId: string, label: string) => {
    Alert.alert('Remove Budget', `Remove ${label}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => deleteMutation.mutate(budgetId),
      },
    ]);
  };

  const shiftPeriod = (delta: number) => {
    if (periodType === 'YEARLY') {
      setYear((y) => y + delta);
      return;
    }
    if (periodType === 'QUARTERLY') {
      const idx = year * 4 + (quarter - 1) + delta;
      const nextYear = Math.floor(idx / 4);
      const nextQ = (idx % 4 + 4) % 4 + 1;
      setYear(nextYear);
      setQuarter(nextQ);
      return;
    }
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    setMonth(d.getUTCMonth() + 1);
    setYear(d.getUTCFullYear());
  };

  if (budgetsQuery.isLoading) {
    return <LoadingState message="Loading budgets..." />;
  }

  const errorMessage =
    budgetsQuery.error instanceof ApiClientError
      ? budgetsQuery.error.message
      : budgetsQuery.error instanceof Error
        ? budgetsQuery.error.message
        : null;

  const summary = budgetsQuery.data;
  const overall = summary?.overallBudget ?? null;
  const categoryBudgets = summary?.categoryBudgets ?? [];
  const alerts = summary?.alerts ?? [];

  const periodHeading =
    periodType === 'YEARLY'
      ? `${year} Annual Budget`
      : periodType === 'QUARTERLY'
        ? `Q${quarter} ${year}`
        : `${MONTH_NAMES[month - 1]} ${year}`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={budgetsQuery.isRefetching}
          onRefresh={() => {
            budgetsQuery.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.periodChips}>
        {(['MONTHLY', 'QUARTERLY', 'YEARLY'] as const).map((pt) => {
          const active = periodType === pt;
          return (
            <Pressable
              key={pt}
              onPress={() => setPeriodType(pt)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {pt === 'MONTHLY' ? 'Monthly' : pt === 'QUARTERLY' ? 'Quarterly' : 'Yearly'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Card style={styles.monthSwitcher}>
        <Pressable onPress={() => shiftPeriod(-1)} style={styles.monthArrow}>
          <ChevronLeft size={20} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.monthLabel}>{periodHeading}</Text>
        <Pressable onPress={() => shiftPeriod(1)} style={styles.monthArrow}>
          <ChevronRight size={20} color={COLORS.textPrimary} />
        </Pressable>
      </Card>

      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => budgetsQuery.refetch()} />
      ) : null}

      {alerts.length > 0 ? (
        <View style={styles.alertBanner}>
          <AlertTriangle size={18} color={COLORS.warning} />
          <Text style={styles.alertBannerText}>
            {alerts.some((a) => a.alertLevel === 'EXCEEDED')
              ? 'One or more budgets exceeded their limit. Expense tracking remains active.'
              : 'Spending is approaching your configured budget threshold (80%+).'}
          </Text>
        </View>
      ) : null}

      <Card>
        <View style={styles.overallHeader}>
          <View style={styles.overallHeaderLeft}>
            <Text style={styles.sectionTitle}>Overall {periodHeading}</Text>
            <Text style={styles.sectionSub}>
              Spent {formatCurrency(summary?.totalPeriodExpenses ?? 0, true)} in period
            </Text>
          </View>
          {overall ? (
            <View style={styles.overallHeaderRight}>
              <Badge
                label={
                  overall.alertLevel === 'EXCEEDED'
                    ? 'Exceeded'
                    : overall.alertLevel === 'APPROACHING'
                      ? 'Approaching'
                      : 'On Track'
                }
                tone={
                  overall.alertLevel === 'EXCEEDED'
                    ? 'expense'
                    : overall.alertLevel === 'APPROACHING'
                      ? 'warning'
                      : 'income'
                }
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete overall ${periodHeading} budget`}
                disabled={deleteMutation.isPending}
                onPress={() =>
                  confirmDeleteBudget(
                    overall.id,
                    `overall budget for "${periodHeading}"`,
                  )
                }
                style={styles.trashBtn}
              >
                <Trash2 size={18} color={COLORS.danger} />
              </Pressable>
            </View>
          ) : null}
        </View>

        {overall ? (
          <BudgetProgressBlock
            budget={overall}
            onEdit={() =>
              navigation.navigate('BudgetForm', {
                budgetId: overall.id,
                categoryId: null,
                categoryName: `Overall (${periodHeading})`,
                periodType,
                month,
                year,
                quarter,
                initialAmount: overall.limitAmount,
                initialRollover: overall.rolloverEnabled,
              })
            }
          />
        ) : (
          <PrimaryButton
            label={`Set Overall ${periodType === 'MONTHLY' ? 'Monthly' : periodType === 'QUARTERLY' ? 'Quarterly' : 'Yearly'} Budget`}
            onPress={() =>
              navigation.navigate('BudgetForm', {
                categoryId: null,
                categoryName: `Overall (${periodHeading})`,
                periodType,
                month,
                year,
                quarter,
                initialAmount: periodType === 'MONTHLY' ? 10000 : periodType === 'QUARTERLY' ? 30000 : 120000,
              })
            }
          />
        )}
      </Card>

      <View style={styles.sectionActions}>
        <PrimaryButton
          label="Set Category Budget"
          onPress={() =>
            navigation.navigate('BudgetForm', {
              periodType,
              month,
              year,
              quarter,
            })
          }
          style={styles.halfBtn}
        />
        <PrimaryButton
          label={showHistory ? 'Hide History' : 'Budget History'}
          variant="secondary"
          onPress={() => setShowHistory((v) => !v)}
          style={styles.halfBtn}
        />
      </View>

      {showHistory ? (
        <Card>
          <View style={styles.historyHeader}>
            <History size={16} color={COLORS.primary} />
            <Text style={styles.sectionTitle}>Budget History</Text>
          </View>
          {historyQuery.isLoading ? (
            <LoadingState message="Loading budget history..." />
          ) : (historyQuery.data?.items ?? []).length === 0 ? (
            <Text style={styles.sectionSub}>No historical budgets recorded yet.</Text>
          ) : (
            <View style={styles.historyList}>
              {historyQuery.data!.items.slice(0, 12).map((h) => (
                <View key={h.id} style={styles.historyRow}>
                  <View>
                    <Text style={styles.historyName}>
                      {h.categoryName ?? 'Overall'} · {h.periodKey}
                    </Text>
                    <Text style={styles.sectionSub}>
                      Spent {formatCurrency(h.spentAmount)} /{' '}
                      {formatCurrency(h.effectiveLimitAmount)}
                    </Text>
                  </View>
                  <Badge
                    label={`${h.utilizationPercent.toFixed(0)}%`}
                    tone={
                      h.alertLevel === 'EXCEEDED'
                        ? 'expense'
                        : h.alertLevel === 'APPROACHING'
                          ? 'warning'
                          : 'income'
                    }
                  />
                </View>
              ))}
            </View>
          )}
        </Card>
      ) : null}

      <Text style={styles.listHeading}>Category Budgets</Text>

      {categoryBudgets.length === 0 ? (
        <EmptyState
          title="No category budgets configured for this period"
          message="Set category budgets to track utilization, rollover, and threshold alerts."
          actionLabel="Add Category Budget"
          onAction={() =>
            navigation.navigate('BudgetForm', {
              periodType,
              month,
              year,
              quarter,
            })
          }
        />
      ) : (
        <View style={styles.list}>
          {categoryBudgets.map((budget) => (
            <Card key={budget.id}>
              <View style={styles.catHeader}>
                <View style={styles.catLeft}>
                  <CategoryIcon
                    icon={budget.categoryIcon ?? 'tag'}
                    color={budget.categoryColor ?? COLORS.primary}
                  />
                  <View>
                    <Text style={styles.catTitle}>
                      {budget.categoryName ?? 'Category'}
                    </Text>
                    <Badge
                      label={
                        budget.alertLevel === 'EXCEEDED'
                          ? 'Exceeded'
                          : budget.alertLevel === 'APPROACHING'
                            ? 'Approaching'
                            : 'Within Budget'
                      }
                      tone={
                        budget.alertLevel === 'EXCEEDED'
                          ? 'expense'
                          : budget.alertLevel === 'APPROACHING'
                            ? 'warning'
                            : 'income'
                      }
                    />
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${budget.categoryName ?? 'budget'}`}
                  disabled={deleteMutation.isPending}
                  onPress={() =>
                    confirmDeleteBudget(
                      budget.id,
                      `budget for "${budget.categoryName ?? 'Category'}"`,
                    )
                  }
                  style={styles.trashBtn}
                >
                  <Trash2 size={18} color={COLORS.danger} />
                </Pressable>
              </View>

              <BudgetProgressBlock
                budget={budget}
                onEdit={() =>
                  navigation.navigate('BudgetForm', {
                    budgetId: budget.id,
                    categoryId: budget.categoryId,
                    categoryName: budget.categoryName,
                    periodType: budget.periodType,
                    month: budget.month,
                    year: budget.year,
                    quarter,
                    initialAmount: budget.limitAmount,
                    initialRollover: budget.rolloverEnabled,
                  })
                }
              />
            </Card>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function BudgetProgressBlock({
  budget,
  onEdit,
}: {
  budget: BudgetDto;
  onEdit: () => void;
}): React.JSX.Element {
  const fillColor =
    budget.alertLevel === 'EXCEEDED'
      ? COLORS.expense
      : budget.alertLevel === 'APPROACHING'
        ? COLORS.warning
        : COLORS.primary;
  const clampedWidth = Math.min(100, Math.max(0, budget.utilizationPercent));

  return (
    <View style={styles.progressWrap}>
      <View style={styles.amountsRow}>
        <Text style={styles.spentLabel}>
          {formatCurrency(budget.spentAmount)} of{' '}
          {formatCurrency(budget.effectiveLimitAmount)}
        </Text>
        <Text style={[styles.pctText, { color: fillColor }]}>
          {budget.utilizationPercent.toFixed(1)}%
        </Text>
      </View>

      {budget.rolloverAmount > 0 ? (
        <Text style={styles.rolloverTag}>
          Includes +{formatCurrency(budget.rolloverAmount)} rollover from previous period
        </Text>
      ) : null}

      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${clampedWidth}%`,
              backgroundColor: fillColor,
            },
          ]}
        />
      </View>

      <View style={styles.bottomRow}>
        <Text
          style={[
            styles.remainingText,
            { color: budget.remainingAmount < 0 ? COLORS.expense : COLORS.textSecondary },
          ]}
        >
          {budget.remainingAmount >= 0
            ? `${formatCurrency(budget.remainingAmount, true)} remaining`
            : `${formatCurrency(Math.abs(budget.remainingAmount), true)} over budget`}
        </Text>
        <Pressable onPress={onEdit}>
          <Text style={styles.editLink}>Edit Limit</Text>
        </Pressable>
      </View>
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
  periodChips: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
  },
  chipActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  monthSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
  },
  monthArrow: {
    padding: SPACING.xs,
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    backgroundColor: COLORS.warningTint,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  alertBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.warning,
  },
  overallHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  overallHeaderLeft: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  overallHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sectionSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  sectionActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  halfBtn: {
    flex: 1,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  historyList: {
    gap: SPACING.xs,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.xs,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  historyName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  listHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  list: {
    gap: SPACING.sm,
  },
  catHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  catLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  catTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  trashBtn: {
    padding: SPACING.xs,
  },
  progressWrap: {
    gap: SPACING.xs,
  },
  amountsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  spentLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  pctText: {
    fontSize: 13,
    fontWeight: '800',
  },
  rolloverTag: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    height: 8,
    borderRadius: 4,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  remainingText: {
    fontSize: 12,
    fontWeight: '600',
  },
  editLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
