import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { CategoryType, RecurringFrequency } from '@spendwise/shared';
import { Pause, Play, Plus, Trash2 } from 'lucide-react-native';
import React from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ApiClientError } from '../../api/client';
import { recurringApi } from '../../api/phase3Endpoints';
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
import { COLORS, SPACING } from '../../theme/tokens';
import { formatCurrency, formatShortDate } from '../../utils/format';

function formatFrequency(freq: RecurringFrequency): string {
  switch (freq) {
    case 'DAILY':
      return 'Daily';
    case 'WEEKLY':
      return 'Weekly';
    case 'MONTHLY':
      return 'Monthly';
    case 'YEARLY':
      return 'Yearly';
  }
}

export function RecurringTransactionsScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.recurring,
    queryFn: recurringApi.list,
  });

  const pauseResumeMutation = useMutation({
    mutationFn: ({ id, pause }: { id: string; pause: boolean }) =>
      pause ? recurringApi.pause(id) : recurringApi.resume(id),
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
    },
  });

  const processDueMutation = useMutation({
    mutationFn: recurringApi.processDue,
    onSuccess: async (res) => {
      await invalidateFinanceQueries(queryClient);
      Alert.alert(
        'Scheduler Completed',
        `Processed ${res.processedCount} due recurring schedule(s).`,
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => recurringApi.remove(id),
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
    },
  });

  if (query.isLoading) {
    return <LoadingState message="Loading recurring schedules..." />;
  }

  const errorMessage =
    query.error instanceof ApiClientError
      ? query.error.message
      : query.error instanceof Error
        ? query.error.message
        : null;

  const items = query.data?.items ?? [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            query.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <View style={styles.actionsRow}>
        <PrimaryButton
          label="Add Schedule"
          onPress={() =>
            navigation.navigate('RecurringForm', {
              initialType: 'EXPENSE' as CategoryType,
            })
          }
          style={styles.actionBtn}
        />
        <PrimaryButton
          label="Run Due Now"
          variant="secondary"
          loading={processDueMutation.isPending}
          onPress={() => processDueMutation.mutate()}
          style={styles.actionBtn}
        />
      </View>

      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => query.refetch()} />
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          title="No recurring schedules"
          message="Automate salary credits, rent, EMIs, and subscriptions cleanly with idempotent scheduling."
          actionLabel="Create Schedule"
          onAction={() => navigation.navigate('RecurringForm', {})}
        />
      ) : (
        items.map((rule) => (
          <Card key={rule.id} style={styles.ruleCard}>
            <View style={styles.ruleTop}>
              <CategoryIcon icon={rule.categoryIcon} color={rule.categoryColor} />
              <View style={styles.ruleInfo}>
                <Text style={styles.ruleTitle}>{rule.title}</Text>
                <Text style={styles.ruleMeta}>
                  {rule.categoryName} · {rule.accountName}
                </Text>
              </View>
              <Text
                style={[
                  styles.ruleAmount,
                  { color: rule.type === 'INCOME' ? COLORS.income : COLORS.expense },
                ]}
              >
                {formatCurrency(rule.amount, true)}
              </Text>
            </View>

            <View style={styles.badgesRow}>
              <Badge label={formatFrequency(rule.frequency)} tone="primary" />
              <Badge
                label={rule.isPaused ? 'Paused' : 'Active'}
                tone={rule.isPaused ? 'warning' : 'income'}
              />
              <Text style={styles.dueText}>
                Next due: {formatShortDate(rule.nextDueDate)}
              </Text>
            </View>

            {rule.lastProcessedDate ? (
              <Text style={styles.lastText}>
                Last recorded: {formatShortDate(rule.lastProcessedDate)}
              </Text>
            ) : null}

            <View style={styles.cardFooter}>
              <Pressable
                onPress={() =>
                  pauseResumeMutation.mutate({ id: rule.id, pause: !rule.isPaused })
                }
                style={styles.iconAction}
              >
                {rule.isPaused ? (
                  <Play size={16} color={COLORS.primary} />
                ) : (
                  <Pause size={16} color={COLORS.warning} />
                )}
                <Text style={styles.iconActionText}>
                  {rule.isPaused ? 'Resume' : 'Pause'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => navigation.navigate('RecurringForm', { ruleId: rule.id })}
                style={styles.iconAction}
              >
                <Plus size={16} color={COLORS.textPrimary} />
                <Text style={styles.iconActionText}>Edit</Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  Alert.alert('Delete Schedule', `Remove "${rule.title}"?`, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => deleteMutation.mutate(rule.id),
                    },
                  ])
                }
                style={styles.iconAction}
              >
                <Trash2 size={16} color={COLORS.danger} />
                <Text style={[styles.iconActionText, { color: COLORS.danger }]}>
                  Delete
                </Text>
              </Pressable>
            </View>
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
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  actionBtn: {
    flex: 1,
  },
  ruleCard: {
    gap: SPACING.xs + 2,
  },
  ruleTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  ruleInfo: {
    flex: 1,
  },
  ruleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  ruleMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  ruleAmount: {
    fontSize: 15,
    fontWeight: '800',
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  dueText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  lastText: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  iconAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  iconActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});
