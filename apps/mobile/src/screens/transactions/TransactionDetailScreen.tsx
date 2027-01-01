import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiClientError } from '../../api/client';
import { transactionsApi } from '../../api/endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge, ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, SPACING } from '../../theme/tokens';
import {
  formatPaymentMethodLabel,
  formatShortDate,
  formatSignedCurrency,
} from '../../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'TransactionDetail'>;

export function TransactionDetailScreen({ route, navigation }: Props): React.JSX.Element {
  const { transactionId } = route.params;
  const queryClient = useQueryClient();

  const txQuery = useQuery({
    queryKey: queryKeys.transaction(transactionId),
    queryFn: () => transactionsApi.getById(transactionId),
  });

  const deleteMutation = useMutation({
    mutationFn: () => transactionsApi.remove(transactionId),
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
    onError: (error) => {
      const msg =
        error instanceof ApiClientError ? error.message : 'Unable to delete transaction';
      Alert.alert('Delete Failed', msg);
    },
  });

  if (txQuery.isLoading) {
    return <LoadingState message="Loading transaction details..." />;
  }

  if (txQuery.error || !txQuery.data?.transaction) {
    return (
      <View style={styles.errorWrap}>
        <ErrorBanner
          message={
            txQuery.error instanceof Error
              ? txQuery.error.message
              : 'Transaction not found'
          }
          onRetry={() => txQuery.refetch()}
        />
      </View>
    );
  }

  const tx = txQuery.data.transaction;

  const confirmDelete = () => {
    Alert.alert(
      'Delete Transaction',
      `Delete "${tx.title}"? Your account balance will be adjusted automatically.`,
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
        <View style={styles.topRow}>
          <CategoryIcon
            icon={tx.category?.icon ?? 'arrow-left-right'}
            color={tx.category?.color ?? COLORS.primary}
            size={22}
          />
          <View style={styles.badgeCluster}>
            {tx.source !== 'MANUAL' ? (
              <Badge label={tx.source.replace('_', ' ')} tone="primary" />
            ) : null}
            <Badge
              label={
                tx.type === 'INCOME'
                  ? 'Income'
                  : tx.type === 'TRANSFER'
                    ? 'Transfer'
                    : 'Expense'
              }
              tone={
                tx.type === 'INCOME'
                  ? 'income'
                  : tx.type === 'TRANSFER'
                    ? 'neutral'
                    : 'expense'
              }
            />
          </View>
        </View>

        <Text style={styles.title}>{tx.title}</Text>
        <Text
          style={[
            styles.amount,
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

        <View style={styles.detailsBlock}>
          <DetailRow label="Category" value={tx.category?.name ?? 'Account Transfer'} />
          {tx.merchant ? <DetailRow label="Merchant" value={tx.merchant} /> : null}
          <DetailRow
            label={tx.type === 'TRANSFER' ? 'From Account' : 'Account'}
            value={tx.account.name}
          />
          {tx.transferAccount ? (
            <DetailRow label="To Account" value={tx.transferAccount.name} />
          ) : null}
          <DetailRow
            label="Payment Method"
            value={formatPaymentMethodLabel(tx.paymentMethod)}
          />
          <DetailRow label="Date" value={formatShortDate(tx.transactionDate)} />
          <DetailRow label="Notes" value={tx.notes || 'No notes added'} isLast />
        </View>

        <View style={styles.actionsRow}>
          <PrimaryButton
            label="Edit"
            variant="secondary"
            onPress={() => navigation.navigate('TransactionForm', { transactionId: tx.id })}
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
    </ScrollView>
  );
}

function DetailRow({
  label,
  value,
  isLast = false,
}: {
  label: string;
  value: string;
  isLast?: boolean;
}): React.JSX.Element {
  return (
    <View style={[styles.detailRow, !isLast && styles.detailDivider]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  errorWrap: {
    flex: 1,
    padding: SPACING.md,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  badgeCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  amount: {
    fontSize: 30,
    fontWeight: '800',
    marginTop: SPACING.xxs,
    marginBottom: SPACING.md,
  },
  detailsBlock: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    gap: SPACING.md,
  },
  detailDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  detailLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  actionBtn: {
    flex: 1,
  },
});
