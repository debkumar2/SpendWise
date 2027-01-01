import type { CategorySpendingPoint } from '@spendwise/shared';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pie, PolarChart } from 'victory-native';
import { COLORS, SPACING } from '../../theme/tokens';
import { formatCurrency } from '../../utils/format';

interface CategoryBreakdownChartProps {
  items: CategorySpendingPoint[];
}

export function CategoryBreakdownChart({
  items,
}: CategoryBreakdownChartProps): React.JSX.Element {
  const chartData = useMemo(
    () =>
      items
        .filter((item) => item.amount > 0)
        .map((item) => ({
          categoryName: item.categoryName,
          amount: item.amount,
          color: item.color,
        })),
    [items],
  );

  if (chartData.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>No expense categories recorded for this period.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.pieBox}>
        <PolarChart
          data={chartData}
          labelKey="categoryName"
          valueKey="amount"
          colorKey="color"
        >
          <Pie.Chart innerRadius="56%" padAngle={2} />
        </PolarChart>
      </View>

      <View style={styles.list}>
        {items.slice(0, 6).map((item) => (
          <View key={item.categoryId} style={styles.row}>
            <View style={styles.rowLeft}>
              <View style={[styles.swatch, { backgroundColor: item.color }]} />
              <Text style={styles.catName} numberOfLines={1}>
                {item.categoryName}
              </Text>
            </View>
            <View style={styles.rowRight}>
              <Text style={styles.amount}>{formatCurrency(item.amount)}</Text>
              <Text style={styles.pct}>{item.percentage.toFixed(1)}%</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: SPACING.md,
  },
  pieBox: {
    height: 185,
  },
  list: {
    gap: SPACING.xs + 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: SPACING.xs,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  catName: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  amount: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  pct: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
    minWidth: 42,
    textAlign: 'right',
  },
  emptyBox: {
    paddingVertical: SPACING.lg,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
