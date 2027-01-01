import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  paymentMethodSchema,
  transactionTypeSchema,
  type PaymentMethod,
  type TransactionType,
} from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { ApiClientError } from '../../api/client';
import { accountsApi, categoriesApi, transactionsApi } from '../../api/endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { FormInput } from '../../components/ui/FormInput';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { EmptyState, ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import { upiBridge } from '../../native/upi';
import type { RootStackParamList } from '../../navigation/types';
import { enqueueOfflineTransaction } from '../../storage/offlineQueue';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import {
  formatCurrency,
  formatPaymentMethodLabel,
  toIsoDateInput,
} from '../../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'TransactionForm'>;

const txFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(120, 'Title must be 120 characters or fewer'),
    merchant: z.string().trim().max(100, 'Merchant must be 100 characters or fewer'),
    amountText: z
      .string()
      .trim()
      .refine((value) => value !== '' && !Number.isNaN(Number(value)), 'Enter a valid amount')
      .refine((value) => Number(value) > 0, 'Amount must be greater than zero')
      .refine(
        (value) => /^\d+(\.\d{1,2})?$/.test(value),
        'Amount can have at most 2 decimal places',
      ),
    type: transactionTypeSchema,
    categoryId: z.string(),
    accountId: z.string().min(1, 'Select an account'),
    transferAccountId: z.string(),
    paymentMethod: paymentMethodSchema,
    dateText: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
    notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer'),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'TRANSFER') {
      if (!val.transferAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['transferAccountId'],
          message: 'Select a destination account',
        });
      } else if (val.transferAccountId === val.accountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['transferAccountId'],
          message: 'Destination account must differ from source account',
        });
      }
    } else if (!val.categoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['categoryId'],
        message: 'Select a category',
      });
    }
  });

type TxFormValues = z.infer<typeof txFormSchema>;

const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'UPI',
  'CASH',
  'BANK_TRANSFER',
  'CARD',
  'OTHER',
];

export function TransactionFormScreen({ route, navigation }: Props): React.JSX.Element {
  const params = route.params ?? {};
  const transactionId = params.transactionId;
  const initialType = params.initialType ?? 'EXPENSE';
  const isEditing = Boolean(transactionId);
  const queryClient = useQueryClient();

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
  });

  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });

  const existingQuery = useQuery({
    queryKey: queryKeys.transaction(transactionId ?? ''),
    queryFn: () => transactionsApi.getById(transactionId!),
    enabled: isEditing,
  });

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<TxFormValues>({
    resolver: zodResolver(txFormSchema),
    defaultValues: {
      title: params.prefillTitle ?? '',
      merchant: params.prefillMerchant ?? '',
      amountText: params.prefillAmount ? String(params.prefillAmount) : '',
      type: initialType,
      categoryId: '',
      accountId: '',
      transferAccountId: '',
      paymentMethod: params.prefillSource === 'UPI_NOTIFICATION' ? 'UPI' : 'UPI',
      dateText: params.prefillDate ? params.prefillDate.slice(0, 10) : toIsoDateInput(new Date()),
      notes: '',
    },
  });

  const activeType = watch('type');
  const selectedCategoryId = watch('categoryId');
  const selectedAccountId = watch('accountId');
  const selectedTransferAccountId = watch('transferAccountId');

  const accounts = useMemo(
    () => accountsQuery.data?.items ?? [],
    [accountsQuery.data?.items],
  );
  const filteredCategories = useMemo(
    () =>
      activeType === 'TRANSFER'
        ? []
        : (categoriesQuery.data?.items ?? []).filter(
            (category) => category.type === activeType,
          ),
    [activeType, categoriesQuery.data?.items],
  );

  useEffect(() => {
    navigation.setOptions({
      title: isEditing ? 'Edit Transaction' : 'Add Transaction',
    });
  }, [isEditing, navigation]);

  useEffect(() => {
    const existing = existingQuery.data?.transaction;
    if (existing) {
      reset({
        title: existing.title,
        merchant: existing.merchant ?? '',
        amountText: String(existing.amount),
        type: existing.type,
        categoryId: existing.categoryId ?? '',
        accountId: existing.accountId,
        transferAccountId: existing.transferAccountId ?? '',
        paymentMethod: existing.paymentMethod,
        dateText: existing.transactionDate.slice(0, 10),
        notes: existing.notes ?? '',
      });
    }
  }, [existingQuery.data, reset]);

  useEffect(() => {
    if (!selectedAccountId && accounts.length > 0) {
      setValue('accountId', accounts[0]!.id);
    }
    if (
      activeType === 'TRANSFER' &&
      (!selectedTransferAccountId || selectedTransferAccountId === selectedAccountId) &&
      accounts.length > 1
    ) {
      const other = accounts.find((a) => a.id !== (selectedAccountId || accounts[0]!.id));
      if (other) {
        setValue('transferAccountId', other.id);
      }
    }
  }, [accounts, activeType, selectedAccountId, selectedTransferAccountId, setValue]);

  useEffect(() => {
    if (activeType === 'TRANSFER') return;
    if (filteredCategories.length === 0) return;
    if (params.prefillCategoryName && !selectedCategoryId) {
      const matched = filteredCategories.find(
        (c) => c.name.toLowerCase() === params.prefillCategoryName?.toLowerCase(),
      );
      if (matched) {
        setValue('categoryId', matched.id);
        return;
      }
    }
    if (!filteredCategories.some((cat) => cat.id === selectedCategoryId)) {
      setValue('categoryId', filteredCategories[0]!.id);
    }
  }, [
    activeType,
    filteredCategories,
    params.prefillCategoryName,
    selectedCategoryId,
    setValue,
  ]);

  const mutation = useMutation({
    mutationFn: async (values: TxFormValues) => {
      const isoDate = new Date(`${values.dateText}T12:00:00.000Z`).toISOString();
      const amount = Number(values.amountText);
      const merchant = values.merchant.trim() || null;
      const notes = values.notes.trim() || null;

      if (isEditing && transactionId) {
        return transactionsApi.update(transactionId, {
          title: values.title,
          merchant,
          amount,
          type: values.type,
          categoryId: values.type === 'TRANSFER' ? null : values.categoryId,
          accountId: values.accountId,
          transferAccountId: values.type === 'TRANSFER' ? values.transferAccountId : null,
          paymentMethod: values.paymentMethod,
          transactionDate: isoDate,
          notes,
        });
      }

      if (values.type === 'TRANSFER') {
        try {
          return await transactionsApi.createTransfer({
            title: values.title,
            amount,
            fromAccountId: values.accountId,
            toAccountId: values.transferAccountId,
            paymentMethod: values.paymentMethod,
            transactionDate: isoDate,
            notes,
          });
        } catch (err) {
          if (err instanceof ApiClientError && err.code === 'NETWORK_ERROR') {
            await enqueueOfflineTransaction({
              title: values.title,
              merchant,
              amount,
              type: 'TRANSFER',
              accountId: values.accountId,
              transferAccountId: values.transferAccountId,
              categoryId: null,
              paymentMethod: values.paymentMethod,
              transactionDate: isoDate,
              notes,
              source: 'MANUAL',
            });
            return { offlineQueued: true };
          }
          throw err;
        }
      }

      const payload = {
        title: values.title,
        merchant,
        amount,
        type: values.type,
        categoryId: values.categoryId,
        accountId: values.accountId,
        transferAccountId: null,
        paymentMethod: values.paymentMethod,
        transactionDate: isoDate,
        notes,
        source: params.prefillSource ?? 'MANUAL',
        externalRef: params.prefillExternalRef ?? null,
      };

      try {
        return await transactionsApi.create(payload);
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'NETWORK_ERROR') {
          await enqueueOfflineTransaction(payload);
          return { offlineQueued: true };
        }
        throw err;
      }
    },
    onSuccess: async (res) => {
      if (params.upiDraftId) {
        await upiBridge.dismissDraft(params.upiDraftId);
      }
      if ('offlineQueued' in res && res.offlineQueued) {
        Alert.alert(
          'Saved Offline',
          'Backend is unreachable. Your transaction was saved to local SQLite and will sync automatically when online.',
        );
        navigation.goBack();
        return;
      }
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
  });

  if (
    accountsQuery.isLoading ||
    categoriesQuery.isLoading ||
    (isEditing && existingQuery.isLoading)
  ) {
    return <LoadingState message="Preparing transaction form..." />;
  }

  if (accounts.length === 0) {
    return (
      <View style={styles.emptyWrap}>
        <EmptyState
          title="No accounts available"
          message="Create a Cash or Bank account first so SpendWise knows which balance to update."
          actionLabel="Create Account"
          onAction={() => navigation.navigate('AccountForm', {})}
        />
      </View>
    );
  }

  const errorMessage =
    mutation.error instanceof ApiClientError
      ? mutation.error.message
      : mutation.error instanceof Error
        ? mutation.error.message
        : null;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Card>
        {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

        <Text style={styles.fieldLabel}>Transaction Type</Text>
        <Controller
          control={control}
          name="type"
          render={({ field: { value, onChange } }) => (
            <View style={styles.typeRow}>
              {(['EXPENSE', 'INCOME', 'TRANSFER'] as TransactionType[]).map((type) => {
                const active = value === type;
                return (
                  <Pressable
                    key={type}
                    onPress={() => onChange(type)}
                    style={[
                      styles.typeBtn,
                      active &&
                        (type === 'EXPENSE'
                          ? styles.expenseActive
                          : type === 'INCOME'
                            ? styles.incomeActive
                            : styles.transferActive),
                    ]}
                  >
                    <Text
                      style={[
                        styles.typeText,
                        active && styles.boldText,
                        active && {
                          color:
                            type === 'EXPENSE'
                              ? COLORS.expense
                              : type === 'INCOME'
                                ? COLORS.income
                                : COLORS.primaryDark,
                        },
                      ]}
                    >
                      {type === 'EXPENSE'
                        ? 'Expense'
                        : type === 'INCOME'
                          ? 'Income'
                          : 'Transfer'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />

        <Controller
          control={control}
          name="title"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Title"
              placeholder={
                activeType === 'EXPENSE'
                  ? 'e.g., Grocery Run'
                  : activeType === 'INCOME'
                    ? 'e.g., Monthly Salary'
                    : 'e.g., Wallet Top-up'
              }
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.title?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="merchant"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Merchant / Payee (Optional)"
              placeholder="e.g., Swiggy, Uber, Amazon"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.merchant?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="amountText"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Amount (₹)"
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.amountText?.message}
            />
          )}
        />

        {activeType !== 'TRANSFER' ? (
          <>
            <View style={styles.labelHeaderRow}>
              <Text style={styles.fieldLabel}>Category</Text>
              <Pressable onPress={() => navigation.navigate('CategoryManager')}>
                <Text style={styles.manageLink}>Manage</Text>
              </Pressable>
            </View>
            <View style={styles.chipWrap}>
              {filteredCategories.map((category) => {
                const active = selectedCategoryId === category.id;
                return (
                  <Pressable
                    key={category.id}
                    onPress={() => setValue('categoryId', category.id)}
                    style={[
                      styles.selectChip,
                      active && {
                        borderColor: category.color,
                        backgroundColor: `${category.color}18`,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.selectChipText,
                        active && styles.selectChipTextSelected,
                      ]}
                    >
                      {category.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {errors.categoryId?.message ? (
              <Text style={styles.errorText}>{errors.categoryId.message}</Text>
            ) : null}
          </>
        ) : null}

        <Text style={styles.fieldLabel}>
          {activeType === 'TRANSFER' ? 'From Account' : 'Account'}
        </Text>
        <View style={styles.chipWrap}>
          {accounts.map((account) => {
            const active = selectedAccountId === account.id;
            return (
              <Pressable
                key={account.id}
                onPress={() => setValue('accountId', account.id)}
                style={[styles.selectChip, active && styles.selectChipPrimary]}
              >
                <Text
                  style={[
                    styles.selectChipText,
                    active && styles.selectChipTextPrimary,
                  ]}
                >
                  {account.name} ({formatCurrency(account.balance)})
                </Text>
              </Pressable>
            );
          })}
        </View>
        {errors.accountId?.message ? (
          <Text style={styles.errorText}>{errors.accountId.message}</Text>
        ) : null}

        {activeType === 'TRANSFER' ? (
          <>
            <Text style={styles.fieldLabel}>To Destination Account</Text>
            <View style={styles.chipWrap}>
              {accounts
                .filter((acc) => acc.id !== selectedAccountId)
                .map((account) => {
                  const active = selectedTransferAccountId === account.id;
                  return (
                    <Pressable
                      key={account.id}
                      onPress={() => setValue('transferAccountId', account.id)}
                      style={[styles.selectChip, active && styles.selectChipPrimary]}
                    >
                      <Text
                        style={[
                          styles.selectChipText,
                          active && styles.selectChipTextPrimary,
                        ]}
                      >
                        {account.name} ({formatCurrency(account.balance)})
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
            {errors.transferAccountId?.message ? (
              <Text style={styles.errorText}>{errors.transferAccountId.message}</Text>
            ) : null}
          </>
        ) : null}

        <Text style={styles.fieldLabel}>Payment Method</Text>
        <Controller
          control={control}
          name="paymentMethod"
          render={({ field: { value, onChange } }) => (
            <View style={styles.chipWrap}>
              {PAYMENT_METHODS.map((method) => {
                const active = value === method;
                return (
                  <Pressable
                    key={method}
                    onPress={() => onChange(method)}
                    style={[styles.selectChip, active && styles.selectChipPrimary]}
                  >
                    <Text
                      style={[
                        styles.selectChipText,
                        active && styles.selectChipTextPrimary,
                      ]}
                    >
                      {formatPaymentMethodLabel(method)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />

        <Controller
          control={control}
          name="dateText"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Transaction Date (YYYY-MM-DD)"
              placeholder="2026-12-31"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.dateText?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="notes"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Notes (Optional)"
              placeholder="Add reference or description"
              multiline
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.notes?.message}
            />
          )}
        />

        <PrimaryButton
          label={isEditing ? 'Update Transaction' : 'Save Transaction'}
          loading={mutation.isPending}
          onPress={handleSubmit((values) => mutation.mutate(values))}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  emptyWrap: {
    flex: 1,
    padding: SPACING.md,
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  labelHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  manageLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: SPACING.xs,
  },
  typeRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  typeBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseActive: {
    borderColor: COLORS.expense,
    backgroundColor: COLORS.expenseTint,
  },
  incomeActive: {
    borderColor: COLORS.income,
    backgroundColor: COLORS.incomeTint,
  },
  transferActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  typeText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  selectChip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  selectChipPrimary: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  selectChipText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  selectChipTextSelected: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  selectChipTextPrimary: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  boldText: {
    fontWeight: '700',
  },
  errorText: {
    marginTop: -SPACING.sm,
    marginBottom: SPACING.md,
    fontSize: 12,
    color: COLORS.danger,
  },
});
