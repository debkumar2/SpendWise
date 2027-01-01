import { API_V1_PREFIX, APP_NAME, HEALTH_ENDPOINT } from '@spendwise/shared';
import React from 'react';
import { Platform, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DARK_PALETTE, LIGHT_PALETTE, SPACING } from '../theme/tokens';

export function HomeScreen(): React.JSX.Element {
  const isDarkMode = useColorScheme() === 'dark';
  const palette = isDarkMode ? DARK_PALETTE : LIGHT_PALETTE;
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.background,
          paddingTop: insets.top + SPACING.lg,
          paddingBottom: insets.bottom + SPACING.lg,
        },
      ]}
    >
      <View
        style={[
          styles.badge,
          { backgroundColor: palette.accentSurface },
        ]}
      >
        <Text style={[styles.badgeText, { color: palette.accent }]}>
          Phase 1 · Project Foundation
        </Text>
      </View>

      <Text style={[styles.title, { color: palette.textPrimary }]}>
        {APP_NAME}
      </Text>
      <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
        Native Android &amp; Express TypeScript Monorepo Shell
      </Text>

      <View
        style={[
          styles.card,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
          },
        ]}
      >
        <InfoRow
          label="Platform"
          value={`${Platform.OS} (${String(Platform.Version)})`}
          textPrimary={palette.textPrimary}
          textSecondary={palette.textSecondary}
        />
        <InfoRow
          label="API Prefix"
          value={API_V1_PREFIX}
          textPrimary={palette.textPrimary}
          textSecondary={palette.textSecondary}
        />
        <InfoRow
          label="Health Route"
          value={HEALTH_ENDPOINT}
          textPrimary={palette.textPrimary}
          textSecondary={palette.textSecondary}
          isLast
        />
      </View>
    </View>
  );
}

interface InfoRowProps {
  label: string;
  value: string;
  textPrimary: string;
  textSecondary: string;
  isLast?: boolean;
}

function InfoRow({
  label,
  value,
  textPrimary,
  textSecondary,
  isLast = false,
}: InfoRowProps): React.JSX.Element {
  return (
    <View style={[styles.row, !isLast && styles.rowSpacing]}>
      <Text style={[styles.rowLabel, { color: textSecondary }]}>{label}</Text>
      <Text style={[styles.rowValue, { color: textPrimary }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'center',
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginBottom: SPACING.md,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    marginBottom: SPACING.xs,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: SPACING.lg,
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowSpacing: {
    marginBottom: SPACING.sm,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '700',
  },
});
