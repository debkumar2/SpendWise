import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { accountTypeSchema, type AccountType } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { ApiClientError } from '../../api/client';
import { accountsApi } from '../../api/endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { FormInput } from '../../components/ui/FormInput';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';

type Props = NativeStackScreenProps<RootStackParamList, 'AccountForm'>;

const accountFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Account name is required')
    .max(60, 'Account name must be 60 characters or fewer'),
  type: accountTypeSchema,
  balanceText: z
    .string()
    .trim()
    .refine((value) => value !== '' && !Number.isNaN(Number(value)), 'Enter a valid balance')
    .refine((value) => Number(value) >= 0, 'Balance cannot be negative')
    .refine(
      (value) => /^\d+(\.\d{1,2})?$/.test(value),
      'Balance can have at most 2 decimal places',
    ),
  institution: z.string().trim().max(80, 'Institution must be 80 characters or fewer').optional(),
});

type AccountFormValues = z.infer<typeof accountFormSchema>;

export function AccountFormScreen({ route, navigation }: Props): React.JSX.Element {
  const accountId = route.params?.accountId;
  const isEditing = Boolean(accountId);
  const queryClient = useQueryClient();

  const existingQuery = useQuery({
    queryKey: queryKeys.account(accountId ?? ''),
    queryFn: () => accountsApi.getById(accountId!),
    enabled: isEditing,
  });

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AccountFormValues>({
    resolver: zodResolver(accountFormSchema),
    defaultValues: {
      name: '',
      type: 'BANK',
      balanceText: '0',
      institution: '',
    },
  });

  useEffect(() => {
    const account = existingQuery.data?.account;
    if (account) {
      reset({
        name: account.name,
        type: account.type,
        balanceText: String(account.balance),
        institution: account.institution ?? '',
      });
    }
  }, [existingQuery.data, reset]);

  useEffect(() => {
    navigation.setOptions({
      title: isEditing ? 'Edit Account' : 'New Account',
    });
  }, [isEditing, navigation]);

  const mutation = useMutation({
    mutationFn: async (values: AccountFormValues) => {
      const payload = {
        name: values.name,
        type: values.type,
        balance: Number(values.balanceText),
        institution: values.institution?.trim() || null,
      };
      if (isEditing && accountId) {
        return accountsApi.update(accountId, payload);
      }
      return accountsApi.create(payload);
    },
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      navigation.goBack();
    },
  });

  if (isEditing && existingQuery.isLoading) {
    return <LoadingState message="Loading account..." />;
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

        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Account Name"
              placeholder="e.g., HDFC Savings or Wallet Cash"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.name?.message}
            />
          )}
        />

        <Text style={styles.fieldLabel}>Account Type</Text>
        <Controller
          control={control}
          name="type"
          render={({ field: { value, onChange } }) => (
            <View style={styles.segmentRow}>
              {(['BANK', 'CASH'] as AccountType[]).map((option) => {
                const active = value === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    onPress={() => onChange(option)}
                    style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  >
                    <Text
                      style={[styles.segmentText, active && styles.segmentTextActive]}
                    >
                      {option === 'BANK' ? 'Bank Account' : 'Cash Wallet'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />

        <Controller
          control={control}
          name="balanceText"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label={isEditing ? 'Current Balance (₹)' : 'Opening Balance (₹)'}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.balanceText?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="institution"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Institution / Note (Optional)"
              placeholder="e.g., HDFC Bank, SBI, Cash in Hand"
              value={value ?? ''}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.institution?.message}
            />
          )}
        />

        <PrimaryButton
          label={isEditing ? 'Save Changes' : 'Create Account'}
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
  content: {
    padding: SPACING.md,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryTint,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
});
