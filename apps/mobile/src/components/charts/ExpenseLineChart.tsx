import { matchFont } from 'react-native-skia';
import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { CartesianChart, Line } from 'victory-native';
import { COLORS, SPACING } from '../../theme/tokens';

export interface TrendPoint {
  label: string;
  expense: number;
  savings?: number;
}

interface ExpenseLineChartProps {
  data: TrendPoint[];
  height?: number;
  showSavingsLine?: boolean;
  emptyMessage?: string;
}

function formatCompactAxis(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 100000) {
    return `${sign}${(abs / 100000).toFixed(1)}L`;
  }
  if (abs >= 1000) {
    return `${sign}${(abs / 1000).toFixed(0)}k`;
  }
  return String(Math.round(value));
}

export function ExpenseLineChart({
  data,
  height = 200,
  showSavingsLine = false,
  emptyMessage = 'Not enough trend points yet.',
}: ExpenseLineChartProps): React.JSX.Element {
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
        expense: point.expense,
        savings: point.savings ?? 0,
      })),
    [data],
  );

  const hasActivity = data.some(
    (point) => point.expense > 0 || (showSavingsLine && (point.savings ?? 0) !== 0),
  );

  if (chartData.length < 2 || !hasActivity) {
    return (
      <View style={[styles.emptyBox, { height }]}>
        <Text style={styles.emptyText}>{emptyMessage}</Text>
      </View>
    );
  }

  return (
    <View>
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.expense }]} />
          <Text style={styles.legendText}>Expenses</Text>
        </View>
        {showSavingsLine ? (
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: COLORS.primary }]} />
            <Text style={styles.legendText}>Savings</Text>
          </View>
        ) : null}
      </View>

      <View style={{ height }}>
        <CartesianChart
          data={chartData}
          xKey="index"
          yKeys={showSavingsLine ? ['expense', 'savings'] : ['expense']}
          domainPadding={{ left: 16, right: 16, top: 18, bottom: 10 }}
          xAxis={{
            font,
            tickCount: Math.min(chartData.length, 6),
            labelColor: COLORS.textMuted,
            lineColor: COLORS.border,
            formatXLabel: (val) => {
              const item = chartData[Math.round(Number(val))];
              return item ? item.label : '';
            },
          }}
          yAxis={[
            {
              font,
              labelColor: COLORS.textMuted,
              lineColor: COLORS.border,
              formatYLabel: (val) => formatCompactAxis(Number(val)),
            },
          ]}
        >
          {({ points }) => (
            <>
              <Line
                points={points.expense}
                color={COLORS.expense}
                strokeWidth={2.5}
              />
              {showSavingsLine ? (
                <Line
                  points={points.savings}
                  color={COLORS.primary}
                  strokeWidth={2.5}
                />
              ) : null}
            </>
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
  emptyBox: {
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
