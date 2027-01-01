import { zodResolver } from '@hookform/resolvers/zod';
import {
  categoryTypeSchema,
  hexColorSchema,
  type CategoryDto,
  type CategoryType,
} from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';
import { ApiClientError } from '../../api/client';
import { categoriesApi } from '../../api/endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { FormInput } from '../../components/ui/FormInput';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge, ErrorBanner, LoadingState } from '../../components/ui/StateViews';
import { CHART_COLORS, COLORS, RADII, SPACING } from '../../theme/tokens';

const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(40, 'Category name must be 40 characters or fewer'),
  type: categoryTypeSchema,
  icon: z.string().trim().min(1),
  color: hexColorSchema,
});

type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export function CategoryManagerScreen(): React.JSX.Element {
  const queryClient = useQueryClient();
  const [activeType, setActiveType] = useState<CategoryType>('EXPENSE');

  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      name: '',
      type: 'EXPENSE',
      icon: 'tag',
      color: CHART_COLORS[0],
    },
  });

  const selectedColor = watch('color');

  const createMutation = useMutation({
    mutationFn: (values: CategoryFormValues) =>
      categoriesApi.create({ ...values, type: activeType }),
    onSuccess: async () => {
      reset({ name: '', type: activeType, icon: 'tag', color: CHART_COLORS[0] });
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => categoriesApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (error) => {
      const msg =
        error instanceof ApiClientError ? error.message : 'Failed to delete category';
      Alert.alert('Cannot Delete Category', msg);
    },
  });

  const items = (categoriesQuery.data?.items ?? []).filter(
    (category) => category.type === activeType,
  );

  const handleDelete = (category: CategoryDto) => {
    Alert.alert('Delete Category', `Delete "${category.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteMutation.mutate(category.id),
      },
    ]);
  };

  if (categoriesQuery.isLoading) {
    return <LoadingState message="Loading categories..." />;
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.tabRow}>
        {(['EXPENSE', 'INCOME'] as CategoryType[]).map((type) => {
          const active = activeType === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="button"
              onPress={() => {
                setActiveType(type);
                setValue('type', type);
              }}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {type === 'EXPENSE' ? 'Expense Categories' : 'Income Categories'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Card>
        <Text style={styles.sectionTitle}>Add Custom Category</Text>
        {createMutation.error ? (
          <ErrorBanner
            message={
              createMutation.error instanceof Error
                ? createMutation.error.message
                : 'Could not add category'
            }
          />
        ) : null}

        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <FormInput
              label="Category Name"
              placeholder={
                activeType === 'EXPENSE' ? 'e.g., Subscriptions' : 'e.g., Dividends'
              }
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.name?.message}
            />
          )}
        />

        <Text style={styles.colorLabel}>Badge Color</Text>
        <View style={styles.colorRow}>
          {CHART_COLORS.map((hex) => (
            <Pressable
              key={hex}
              onPress={() => setValue('color', hex)}
              style={[
                styles.colorCircle,
                { backgroundColor: hex },
                selectedColor === hex && styles.colorSelected,
              ]}
            />
          ))}
        </View>

        <PrimaryButton
          label={`Add ${activeType === 'EXPENSE' ? 'Expense' : 'Income'} Category`}
          loading={createMutation.isPending}
          onPress={handleSubmit((values) => createMutation.mutate(values))}
        />
      </Card>

      <Card style={styles.listCard}>
        <Text style={styles.sectionTitle}>
          Active Categories ({items.length})
        </Text>
        {items.map((category, idx) => (
          <View
            key={category.id}
            style={[styles.catRow, idx < items.length - 1 && styles.divider]}
          >
            <CategoryIcon icon={category.icon} color={category.color} />
            <View style={styles.catInfo}>
              <Text style={styles.catName}>{category.name}</Text>
              <Badge
                label={category.isDefault ? 'Default' : 'Custom'}
                tone={category.isDefault ? 'neutral' : 'primary'}
              />
            </View>
            {!category.isDefault ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${category.name}`}
                onPress={() => handleDelete(category)}
                style={styles.deleteIconBtn}
              >
                <Trash2 size={18} color={COLORS.danger} />
              </Pressable>
            ) : null}
          </View>
        ))}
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
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  tabRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  tabBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBtnActive: {
    backgroundColor: COLORS.primaryTint,
    borderColor: COLORS.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
  },
  colorLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xs,
  },
  colorRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
    flexWrap: 'wrap',
  },
  colorCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  colorSelected: {
    borderWidth: 3,
    borderColor: COLORS.textPrimary,
  },
  listCard: {
    paddingBottom: SPACING.xs,
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  catInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  catName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  deleteIconBtn: {
    padding: SPACING.xs,
  },
});
