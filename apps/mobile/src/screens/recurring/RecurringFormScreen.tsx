import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  categoryTypeSchema,
  paymentMethodSchema,
  recurringFrequencySchema,
  type CategoryType,
  type PaymentMethod,
  type RecurringFrequency,
} from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { ApiClientError } from '../../api/client';
import { accountsApi, categoriesApi } from '../../api/endpoints';
import { recurringApi } from '../../api/phase3Endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { FormInput } from '../../components/ui/FormInput';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatPaymentMethodLabel, toIsoDateInput } from '../../utils/format';

type Props = NativeStackScreenProps<RootStackParamList, 'RecurringForm'>;

const recurringFormSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  merchant: z.string().trim().max(100),
  amountText: z
    .string()
    .trim()
    .refine((v) => v !== '' && !Number.isNaN(Number(v)) && Number(v) > 0, 'Valid positive amount required')
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), 'Max 2 decimal places'),
  type: categoryTypeSchema,
  categoryId: z.string().min(1, 'Select category'),
  accountId: z.string().min(1, 'Select account'),
  paymentMethod: paymentMethodSchema,
  frequency: recurringFrequencySchema,
  startDateText: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  notes: z.string().trim().max(500),
});

type RecurringFormValues = z.infer<typeof recurringFormSchema>;

const FREQUENCIES: readonly RecurringFrequency[] = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'YEARLY',
];
const METHODS: readonly PaymentMethod[] = [
  'UPI',
  'BANK_TRANSFER',
  'CARD',
  'CASH',
  'OTHER',
];

export function RecurringFormScreen({ route, navigation }: Props): React.JSX.Element {
  const ruleId = route.params?.ruleId;
  const initialType = route.params?.initialType ?? 'EXPENSE';
  const isEditing = Boolean(ruleId);
  const queryClient = useQueryClient();

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
  });
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });
  const listQuery = useQuery({
    queryKey: queryKeys.recurring,
    queryFn: recurringApi.list,
    enabled: isEditing,
  });

  const existingRule = useMemo(
    () => (listQuery.data?.items ?? []).find((r) => r.id === ruleId),
    [listQuery.data?.items, ruleId],
  );

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RecurringFormValues>({
    resolver: zodResolver(recurringFormSchema),
    defaultValues: {
      title: '',
      merchant: '',
      amountText: '',
      type: initialType,
      categoryId: '',
      accountId: '',
      paymentMethod: 'UPI',
      frequency: 'MONTHLY',
      startDateText: toIsoDateInput(new Date()),
      notes: '',
    },
  });

  const activeType = watch('type');
  const selectedCatId = watch('categoryId');
  const selectedAccId = watch('accountId');

  const accounts = useMemo(
    () => accountsQuery.data?.items ?? [],
    [accountsQuery.data?.items],
  );
  const categories = useMemo(
    () => (categoriesQuery.data?.items ?? []).filter((c) => c.type === activeType),
    [activeType, categoriesQuery.data?.items],
  );

  useEffect(() => {
    navigation.setOptions({
      title: isEditing ? 'Edit Recurring Schedule' : 'Add Recurring Schedule',
    });
  }, [isEditing, navigation]);

  useEffect(() => {
    if (existingRule) {
      reset({
        title: existingRule.title,
        merchant: existingRule.merchant ?? '',
        amountText: String(existingRule.amount),
        type: existingRule.type,
        categoryId: existingRule.categoryId,
        accountId: existingRule.accountId,
        paymentMethod: existingRule.paymentMethod,
        frequency: existingRule.frequency,
        startDateText: existingRule.nextDueDate.slice(0, 10),
        notes: existingRule.notes ?? '',
      });
    }
  }, [existingRule, reset]);

  useEffect(() => {
    if (!selectedAccId && accounts.length > 0) {
      setValue('accountId', accounts[0]!.id);
    }
  }, [accounts, selectedAccId, setValue]);

  useEffect(() => {
    if (
      categories.length > 0 &&
      !categories.some((c) => c.id === selectedCatId)
    ) {
      setValue('categoryId', categories[0]!.id);
    }
  }, [categories, selectedCatId, setValue]);

  const mutation = useMutation({
    mutationFn: async (values: RecurringFormValues) => {
      if (isEditing && ruleId) {
        return recurringApi.update(ruleId, {
          title: values.title,
          merchant: values.merchant.trim() || null,
          amount: Number(values.amountText),
          type: values.type,
          categoryId: values.categoryId,
          accountId: values.accountId,
          paymentMethod: values.paymentMethod,
          frequency: values.frequency,
          nextDueDate: values.startDateText,
          notes: values.notes.trim() || null,
        });
      }
      return recurringApi.create({
        title: values.title,
        merchant: values.merchant.trim() || null,
        amount: Number(values.amountText),
        type: values.type,
        categoryId: values.categoryId,
        accountId: values.accountId,
        paymentMethod: values.paymentMethod,
        frequency: values.frequency,
        startDate: values.startDateText,
        notes: values.notes.trim() || null,
      });
    },
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
  });

  if (accountsQuery.isLoading || categoriesQuery.isLoading) {
    return <LoadingState message="Loading form..." />;
  }

  const errorMessage =
    mutation.error instanceof ApiClientError
      ? mutation.error.message
      : mutation.error instanceof Error
        ? mutation.error.message
        : null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

        <Text style={styles.label}>Type</Text>
        <Controller
          control={control}
          name="type"
          render={({ field: { value, onChange } }) => (
            <View style={styles.chipRow}>
              {(['EXPENSE', 'INCOME'] as CategoryType[]).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => onChange(t)}
                  style={[styles.chip, value === t && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{t}</Text>
                </Pressable>
              ))}
            </View>
          )}
        />

        <Controller
          control={control}
          name="title"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Schedule Title"
              placeholder="e.g., House Rent or Salary"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.title?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="amountText"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Amount (₹)"
              keyboardType="decimal-pad"
              placeholder="0.00"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.amountText?.message}
            />
          )}
        />

        <Text style={styles.label}>Frequency</Text>
        <Controller
          control={control}
          name="frequency"
          render={({ field: { value, onChange } }) => (
            <View style={styles.chipRow}>
              {FREQUENCIES.map((freq) => (
                <Pressable
                  key={freq}
                  onPress={() => onChange(freq)}
                  style={[styles.chip, value === freq && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{freq}</Text>
                </Pressable>
              ))}
            </View>
          )}
        />

        <Text style={styles.label}>Category</Text>
        <View style={styles.chipRow}>
          {categories.map((cat) => (
            <Pressable
              key={cat.id}
              onPress={() => setValue('categoryId', cat.id)}
              style={[styles.chip, selectedCatId === cat.id && styles.chipActive]}
            >
              <Text style={styles.chipText}>{cat.name}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Account</Text>
        <View style={styles.chipRow}>
          {accounts.map((acc) => (
            <Pressable
              key={acc.id}
              onPress={() => setValue('accountId', acc.id)}
              style={[styles.chip, selectedAccId === acc.id && styles.chipActive]}
            >
              <Text style={styles.chipText}>{acc.name}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Payment Method</Text>
        <Controller
          control={control}
          name="paymentMethod"
          render={({ field: { value, onChange } }) => (
            <View style={styles.chipRow}>
              {METHODS.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => onChange(m)}
                  style={[styles.chip, value === m && styles.chipActive]}
                >
                  <Text style={styles.chipText}>{formatPaymentMethodLabel(m)}</Text>
                </Pressable>
              ))}
            </View>
          )}
        />

        <Controller
          control={control}
          name="startDateText"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label={isEditing ? 'Next Due Date (YYYY-MM-DD)' : 'Start Date (YYYY-MM-DD)'}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.startDateText?.message}
            />
          )}
        />

        <PrimaryButton
          label={isEditing ? 'Update Schedule' : 'Create Schedule'}
          loading={mutation.isPending}
          onPress={handleSubmit((v) => mutation.mutate(v))}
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
  content: {
    padding: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 7,
    borderRadius: RADII.md,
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
    color: COLORS.textPrimary,
  },
});
