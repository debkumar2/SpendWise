import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BudgetPeriodType } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { z } from 'zod';
import { ApiClientError } from '../../api/client';
import { budgetsApi, categoriesApi } from '../../api/endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { FormInput } from '../../components/ui/FormInput';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';

type Props = NativeStackScreenProps<RootStackParamList, 'BudgetForm'>;

const budgetFormSchema = z.object({
  categoryId: z.string().nullable(),
  amountText: z
    .string()
    .trim()
    .refine((value) => value !== '' && !Number.isNaN(Number(value)), 'Enter a valid limit')
    .refine((value) => Number(value) > 0, 'Budget limit must be greater than zero')
    .refine(
      (value) => /^\d+(\.\d{1,2})?$/.test(value),
      'Amount can have at most 2 decimal places',
    ),
});

type BudgetFormValues = z.infer<typeof budgetFormSchema>;

export function BudgetFormScreen({ route, navigation }: Props): React.JSX.Element {
  const {
    budgetId,
    categoryId,
    categoryName,
    periodType: initialPeriodType = 'MONTHLY',
    month,
    year,
    quarter: initialQuarter,
    initialAmount,
    initialRollover = false,
  } = route.params;

  const isEditing = Boolean(budgetId);
  const queryClient = useQueryClient();
  const [periodType, setPeriodType] = useState<BudgetPeriodType>(initialPeriodType);
  const [quarter, setQuarter] = useState<number>(
    initialQuarter ?? Math.floor((month - 1) / 3) + 1,
  );
  const [rolloverEnabled, setRolloverEnabled] = useState<boolean>(initialRollover);

  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories('EXPENSE'),
    queryFn: () => categoriesApi.list('EXPENSE'),
  });

  const {
    control,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<BudgetFormValues>({
    resolver: zodResolver(budgetFormSchema),
    defaultValues: {
      categoryId: categoryId === undefined ? null : categoryId,
      amountText: initialAmount !== undefined ? String(initialAmount) : '',
    },
  });

  const selectedCategoryId = watch('categoryId');

  useEffect(() => {
    navigation.setOptions({
      title: isEditing ? 'Edit Budget Limit' : 'Configure Budget',
    });
  }, [isEditing, navigation]);

  const mutation = useMutation({
    mutationFn: async (values: BudgetFormValues) => {
      const amount = Number(values.amountText);
      if (isEditing && budgetId) {
        return budgetsApi.update(budgetId, { amount, rolloverEnabled });
      }
      return budgetsApi.upsert({
        categoryId: values.categoryId,
        periodType,
        month,
        quarter: periodType === 'QUARTERLY' ? quarter : undefined,
        year,
        amount,
        rolloverEnabled,
      });
    },
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => budgetsApi.remove(id),
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
  });

  if (categoriesQuery.isLoading) {
    return <LoadingState message="Loading expense categories..." />;
  }

  const expenseCategories = categoriesQuery.data?.items ?? [];
  const activeError = mutation.error ?? deleteMutation.error;
  const errorMessage =
    activeError instanceof ApiClientError
      ? activeError.message
      : activeError instanceof Error
        ? activeError.message
        : null;

  const periodDisplay =
    periodType === 'YEARLY'
      ? `Year ${year}`
      : periodType === 'QUARTERLY'
        ? `Q${quarter} ${year}`
        : `${String(month).padStart(2, '0')}/${year}`;

  const confirmDelete = () => {
    if (!budgetId) {
      return;
    }
    Alert.alert(
      'Remove Budget',
      `Remove "${categoryName ?? 'Overall Budget'}" for ${periodDisplay}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(budgetId),
        },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Card>
        {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

        <Text style={styles.periodLabel}>Budget Period: {periodDisplay}</Text>

        {!isEditing ? (
          <>
            <Text style={styles.fieldLabel}>Budget Period Type</Text>
            <View style={styles.chipWrap}>
              {(['MONTHLY', 'QUARTERLY', 'YEARLY'] as const).map((pt) => (
                <Pressable
                  key={pt}
                  onPress={() => setPeriodType(pt)}
                  style={[styles.chip, periodType === pt && styles.chipActive]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      periodType === pt && styles.chipTextActive,
                    ]}
                  >
                    {pt === 'MONTHLY'
                      ? 'Monthly'
                      : pt === 'QUARTERLY'
                        ? 'Quarterly'
                        : 'Yearly'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {periodType === 'QUARTERLY' ? (
              <>
                <Text style={styles.fieldLabel}>Quarter</Text>
                <View style={styles.chipWrap}>
                  {[1, 2, 3, 4].map((q) => (
                    <Pressable
                      key={q}
                      onPress={() => setQuarter(q)}
                      style={[styles.chip, quarter === q && styles.chipActive]}
                    >
                      <Text
                        style={[styles.chipText, quarter === q && styles.chipTextActive]}
                      >
                        Q{q}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
          </>
        ) : null}

        {isEditing ? (
          <View style={styles.lockedScope}>
            <Text style={styles.scopeLabel}>Target</Text>
            <Text style={styles.scopeValue}>
              {categoryName ?? 'Overall Budget'}
            </Text>
          </View>
        ) : (
          <View>
            <Text style={styles.fieldLabel}>Budget Target</Text>
            <View style={styles.chipWrap}>
              <Pressable
                onPress={() => setValue('categoryId', null)}
                style={[
                  styles.chip,
                  selectedCategoryId === null && styles.chipActive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    selectedCategoryId === null && styles.chipTextActive,
                  ]}
                >
                  Overall Budget
                </Text>
              </Pressable>
              {expenseCategories.map((cat) => {
                const active = selectedCategoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setValue('categoryId', cat.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <Controller
          control={control}
          name="amountText"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Budget Limit (₹)"
              placeholder="e.g., 10000"
              keyboardType="decimal-pad"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.amountText?.message}
            />
          )}
        />

        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchTitle}>Enable Budget Rollover</Text>
            <Text style={styles.switchSub}>
              Carry forward unspent budget from the previous period.
            </Text>
          </View>
          <Switch
            value={rolloverEnabled}
            onValueChange={setRolloverEnabled}
            trackColor={{ true: COLORS.primaryTint, false: COLORS.borderStrong }}
            thumbColor={rolloverEnabled ? COLORS.primary : COLORS.surfaceMuted}
          />
        </View>

        <PrimaryButton
          label={isEditing ? 'Update Budget' : 'Save Budget'}
          loading={mutation.isPending}
          disabled={deleteMutation.isPending}
          onPress={handleSubmit((values) => mutation.mutate(values))}
        />
        {isEditing && budgetId ? (
          <PrimaryButton
            label="Delete Budget"
            variant="danger"
            loading={deleteMutation.isPending}
            disabled={mutation.isPending}
            onPress={confirmDelete}
            style={styles.deleteBtn}
          />
        ) : null}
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
  },
  periodLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: SPACING.md,
  },
  lockedScope: {
    marginBottom: SPACING.md,
    padding: SPACING.sm,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.md,
  },
  scopeLabel: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  scopeValue: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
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
    fontSize: 13,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  chipTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    marginBottom: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  switchInfo: {
    flex: 1,
    paddingRight: SPACING.md,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  switchSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  deleteBtn: {
    marginTop: SPACING.sm,
  },
});
