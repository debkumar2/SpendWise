import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { AccountDto } from '@spendwise/shared';
import { useQuery } from '@tanstack/react-query';
import { Banknote, Building2, Plus } from 'lucide-react-native';
import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ApiClientError } from '../../api/client';
import { accountsApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge, EmptyState, ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency } from '../../utils/format';

export function AccountsScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
  });

  if (accountsQuery.isLoading) {
    return <LoadingState message="Loading accounts..." />;
  }

  const errorMessage =
    accountsQuery.error instanceof ApiClientError
      ? accountsQuery.error.message
      : accountsQuery.error instanceof Error
        ? accountsQuery.error.message
        : null;

  const accounts = accountsQuery.data?.items ?? [];
  const totalBalance = accountsQuery.data?.totalAvailableBalance ?? 0;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={accountsQuery.isRefetching}
          onRefresh={() => {
            accountsQuery.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => accountsQuery.refetch()} />
      ) : null}

      <Card style={styles.summaryCard}>
        <Text style={styles.summaryLabel}>Total Available Balance</Text>
        <Text style={styles.summaryAmount}>{formatCurrency(totalBalance, true)}</Text>
        <Text style={styles.summaryMeta}>
          {accounts.length} active {accounts.length === 1 ? 'account' : 'accounts'}
        </Text>
        <PrimaryButton
          label="Add Account"
          onPress={() => navigation.navigate('AccountForm', {})}
          style={styles.addBtn}
        />
      </Card>

      {accounts.length === 0 ? (
        <EmptyState
          title="No accounts yet"
          message="Add a Cash wallet or Bank account to track balances and record transactions."
          actionLabel="Create First Account"
          onAction={() => navigation.navigate('AccountForm', {})}
        />
      ) : (
        <View style={styles.list}>
          {accounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              onPress={() => navigation.navigate('AccountDetail', { accountId: account.id })}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function AccountRow({
  account,
  onPress,
}: {
  account: AccountDto;
  onPress: () => void;
}): React.JSX.Element {
  const isCash = account.type === 'CASH';

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      <Card style={styles.accountCard}>
        <View style={styles.row}>
          <View style={styles.left}>
            <View
              style={[
                styles.iconWrap,
                { backgroundColor: isCash ? COLORS.incomeTint : COLORS.primaryTint },
              ]}
            >
              {isCash ? (
                <Banknote size={20} color={COLORS.income} />
              ) : (
                <Building2 size={20} color={COLORS.primary} />
              )}
            </View>
            <View style={styles.nameWrap}>
              <Text style={styles.name}>{account.name}</Text>
              <View style={styles.metaRow}>
                <Badge
                  label={isCash ? 'Cash' : 'Bank'}
                  tone={isCash ? 'income' : 'primary'}
                />
                {account.institution ? (
                  <Text style={styles.institution} numberOfLines={1}>
                    {account.institution}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
          <View style={styles.right}>
            <Text style={styles.balance}>{formatCurrency(account.balance, true)}</Text>
            <Text style={styles.txCount}>
              {account.transactionCount ?? 0} txns
            </Text>
          </View>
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
  content: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  summaryCard: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primaryDark,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primaryTint,
  },
  summaryAmount: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.white,
    marginTop: SPACING.xxs,
  },
  summaryMeta: {
    fontSize: 13,
    color: COLORS.primaryTint,
    marginTop: SPACING.xxs,
  },
  addBtn: {
    marginTop: SPACING.md,
    backgroundColor: COLORS.white,
  },
  list: {
    gap: SPACING.sm,
  },
  accountCard: {
    paddingVertical: SPACING.sm + 2,
  },
  pressed: {
    opacity: 0.85,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: SPACING.sm,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameWrap: {
    flex: 1,
    gap: SPACING.xxs,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  institution: {
    fontSize: 12,
    color: COLORS.textMuted,
    flexShrink: 1,
  },
  right: {
    alignItems: 'flex-end',
  },
  balance: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  txCount: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});

export { Plus };
