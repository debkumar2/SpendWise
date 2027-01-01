import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { insightsApi } from '../../api/phase3Endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../components/ui/StateViews';
import { COLORS, RADII, SPACING } from '../../theme/tokens';

export function InsightsScreen(): React.JSX.Element {
  const now = new Date();
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [year, setYear] = useState(now.getUTCFullYear());

  const query = useQuery({
    queryKey: queryKeys.insights(month, year),
    queryFn: () => insightsApi.monthly(month, year),
  });

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(year, month - 1 + delta, 1));
    setMonth(d.getUTCMonth() + 1);
    setYear(d.getUTCFullYear());
  };

  if (query.isLoading) {
    return <LoadingState message="Analyzing your financial patterns..." />;
  }

  const errorMessage =
    query.error instanceof ApiClientError
      ? query.error.message
      : query.error instanceof Error
        ? query.error.message
        : null;

  const insights = query.data?.insights ?? [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            query.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <Card style={styles.switcher}>
        <Pressable onPress={() => shiftMonth(-1)} style={styles.arrow}>
          <ChevronLeft size={20} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.monthLabel}>
          {String(month).padStart(2, '0')}/{year} Insights
        </Text>
        <Pressable onPress={() => shiftMonth(1)} style={styles.arrow}>
          <ChevronRight size={20} color={COLORS.textPrimary} />
        </Pressable>
      </Card>

      {errorMessage ? (
        <ErrorBanner message={errorMessage} onRetry={() => query.refetch()} />
      ) : null}

      {insights.length === 0 ? (
        <EmptyState
          title="No insights generated"
          message="Add transactions across categories and months to unlock deterministic insights."
        />
      ) : (
        insights.map((item) => {
          const tone =
            item.severity === 'positive'
              ? 'income'
              : item.severity === 'alert'
                ? 'expense'
                : item.severity === 'warning'
                  ? 'warning'
                  : 'primary';

          return (
            <Card key={item.id} style={styles.insightCard}>
              <View style={styles.headerRow}>
                <View style={styles.titleWrap}>
                  <Sparkles size={16} color={COLORS.primary} />
                  <Text style={styles.title}>{item.title}</Text>
                </View>
                <Badge label={item.severity.toUpperCase()} tone={tone} />
              </View>

              <Text style={styles.message}>{item.message}</Text>

              <View style={styles.calcBox}>
                <Text style={styles.calcHeading}>Calculation Basis</Text>
                <Text style={styles.calcText}>{item.calculationExplanation}</Text>
              </View>
            </Card>
          );
        })
      )}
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
  switcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
  },
  arrow: {
    padding: SPACING.xs,
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  insightCard: {
    gap: SPACING.xs + 2,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.xs,
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  calcBox: {
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    marginTop: 2,
  },
  calcHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 2,
  },
  calcText: {
    fontSize: 12,
    color: COLORS.textPrimary,
  },
});
