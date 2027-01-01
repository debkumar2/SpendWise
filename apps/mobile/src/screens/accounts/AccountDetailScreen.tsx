import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiClientError } from '../../api/client';
import { accountsApi, transactionsApi } from '../../api/endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge, EmptyState, ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, SPACING } from '../../theme/tokens';
import { formatCurrency, formatShortDate, formatSignedCurrency } from '../../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'AccountDetail'>;

export function AccountDetailScreen({ route, navigation }: Props): React.JSX.Element {
  const { accountId } = route.params;
  const queryClient = useQueryClient();

  const accountQuery = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountsApi.getById(accountId),
  });

  const txQuery = useQuery({
    queryKey: queryKeys.transactions({ accountId, limit: 10, page: 1 }),
    queryFn: () => transactionsApi.list({ accountId, limit: 10, page: 1 }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => accountsApi.remove(accountId),
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
    onError: (error) => {
      const msg =
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete account right now.';
      Alert.alert('Cannot Delete Account', msg);
    },
  });

  if (accountQuery.isLoading) {
    return <LoadingState message="Loading account details..." />;
  }

  if (accountQuery.error || !accountQuery.data?.account) {
    return (
      <View style={styles.screenPadding}>
        <ErrorBanner
          message={
            accountQuery.error instanceof Error
              ? accountQuery.error.message
              : 'Account not found'
          }
          onRetry={() => accountQuery.refetch()}
        />
      </View>
    );
  }

  const account = accountQuery.data.account;
  const recentTx = txQuery.data?.items ?? [];

  const confirmDelete = () => {
    Alert.alert(
      'Delete Account',
      `Are you sure you want to delete "${account.name}"? Accounts with existing transactions cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(),
        },
      ],
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>{account.name}</Text>
            <Text style={styles.subtitle}>
              {account.institution ?? 'Personal Account'}
            </Text>
          </View>
          <Badge
            label={account.type === 'CASH' ? 'Cash' : 'Bank'}
            tone={account.type === 'CASH' ? 'income' : 'primary'}
          />
        </View>

        <Text style={styles.balanceLabel}>Available Balance</Text>
        <Text style={styles.balanceValue}>{formatCurrency(account.balance, true)}</Text>

        <View style={styles.actionsRow}>
          <PrimaryButton
            label="Edit Account"
            variant="secondary"
            onPress={() => navigation.navigate('AccountForm', { accountId })}
            style={styles.actionBtn}
          />
          <PrimaryButton
            label="Delete"
            variant="danger"
            loading={deleteMutation.isPending}
            onPress={confirmDelete}
            style={styles.actionBtn}
          />
        </View>
      </Card>

      <Text style={styles.sectionHeading}>Recent Activity in This Account</Text>
      {txQuery.isLoading ? (
        <LoadingState message="Loading transactions..." />
      ) : recentTx.length === 0 ? (
        <EmptyState
          title="No transactions yet"
          message="Transactions assigned to this account will appear here."
        />
      ) : (
        <Card style={styles.txListCard}>
          {recentTx.map((tx, idx) => (
            <View
              key={tx.id}
              style={[styles.txRow, idx < recentTx.length - 1 && styles.txDivider]}
            >
              <CategoryIcon
                icon={tx.category?.icon ?? 'arrow-left-right'}
                color={tx.category?.color ?? COLORS.primary}
              />
              <View style={styles.txCenter}>
                <Text style={styles.txTitle}>{tx.title}</Text>
                <Text style={styles.txMeta}>
                  {tx.category?.name ??
                    (tx.transferAccount
                      ? `Transfer -> ${tx.transferAccount.name}`
                      : 'Transfer')}{' '}
                  · {formatShortDate(tx.transactionDate)}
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
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screenPadding: {
    flex: 1,
    padding: SPACING.md,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  balanceLabel: {
    marginTop: SPACING.md,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  balanceValue: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: SPACING.xxs,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  actionBtn: {
    flex: 1,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: SPACING.xs,
  },
  txListCard: {
    paddingVertical: SPACING.xs,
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
  txCenter: {
    flex: 1,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  txMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
});
