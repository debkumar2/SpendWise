import { matchFont } from 'react-native-skia';
import type { IncomeExpensePoint } from '@spendwise/shared';
import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { BarGroup, CartesianChart } from 'victory-native';
import { COLORS, SPACING } from '../../theme/tokens';

interface IncomeExpenseChartProps {
  data: IncomeExpensePoint[];
  height?: number;
}

function formatCompactAxis(value: number): string {
  if (value >= 100000) {
    return `${(value / 100000).toFixed(1)}L`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(0)}k`;
  }
  return String(Math.round(value));
}

export function IncomeExpenseChart({
  data,
  height = 210,
}: IncomeExpenseChartProps): React.JSX.Element {
  const font = useMemo(
    () =>
      matchFont({
        fontFamily: Platform.select({ android: 'sans-serif', default: 'System' }),
        fontSize: 11,
      }),
    [],
  );

  const chartData = useMemo(
    () =>
      data.map((point, index) => ({
        index,
        label: point.label,
        income: point.income,
        expense: point.expense,
      })),
    [data],
  );

  const hasActivity = data.some((point) => point.income > 0 || point.expense > 0);

  if (data.length === 0 || !hasActivity) {
    return (
      <View style={[styles.emptyContainer, { height }]}>
        <Text style={styles.emptyText}>
          Add income or expense transactions to visualize trends.
        </Text>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.income }]} />
          <Text style={styles.legendText}>Income</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.expense }]} />
          <Text style={styles.legendText}>Expense</Text>
        </View>
      </View>

      <View style={{ height }}>
        <CartesianChart
          data={chartData}
          xKey="index"
          yKeys={['income', 'expense']}
          domainPadding={{ left: 28, right: 28, top: 16 }}
          xAxis={{
            font,
            tickCount: Math.min(chartData.length, 6),
            labelColor: COLORS.textMuted,
            lineColor: COLORS.border,
            formatXLabel: (value) => {
              const item = chartData[Math.round(Number(value))];
              return item ? item.label : '';
            },
          }}
          yAxis={[
            {
              font,
              labelColor: COLORS.textMuted,
              lineColor: COLORS.border,
              formatYLabel: (value) => formatCompactAxis(Number(value)),
            },
          ]}
        >
          {({ points, chartBounds }) => (
            <BarGroup
              chartBounds={chartBounds}
              betweenGroupPadding={0.35}
              withinGroupPadding={0.14}
              roundedCorners={{ topLeft: 4, topRight: 4 }}
            >
              <BarGroup.Bar points={points.income} color={COLORS.income} />
              <BarGroup.Bar points={points.expense} color={COLORS.expense} />
            </BarGroup>
          )}
        </CartesianChart>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legendRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginBottom: SPACING.xs,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs + 2,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.md,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
