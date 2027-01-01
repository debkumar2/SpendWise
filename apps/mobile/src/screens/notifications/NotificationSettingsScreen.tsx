import type { NotificationPreferenceDto } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { notificationsApi } from '../../api/phase3Endpoints';
import { queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from '../../components/ui/StateViews';
import { notificationsBridge } from '../../native/notifications';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatShortDate } from '../../utils/format';

export function NotificationSettingsScreen(): React.JSX.Element {
  const queryClient = useQueryClient();
  const [hasPermission, setHasPermission] = useState(false);
  const [thresholdText, setThresholdText] = useState('5000');

  const prefsQuery = useQuery({
    queryKey: queryKeys.notificationPrefs,
    queryFn: notificationsApi.getPreferences,
  });
  const alertsQuery = useQuery({
    queryKey: queryKeys.notificationAlerts,
    queryFn: notificationsApi.listAlerts,
  });

  useEffect(() => {
    notificationsBridge
      .hasPermission()
      .then(setHasPermission)
      .catch(() => setHasPermission(false));
  }, []);

  useEffect(() => {
    if (prefsQuery.data) {
      setThresholdText(String(prefsQuery.data.largeTransactionThreshold));
    }
  }, [prefsQuery.data]);

  const updatePrefMutation = useMutation({
    mutationFn: notificationsApi.updatePreferences,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.notificationPrefs });
    },
    onError: (err) => {
      Alert.alert(
        'Update Failed',
        err instanceof ApiClientError ? err.message : 'Unable to save preference',
      );
    },
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.notificationAlerts });
    },
  });

  if (prefsQuery.isLoading) {
    return <LoadingState message="Loading notification preferences..." />;
  }

  const prefs = prefsQuery.data;
  const alerts = alertsQuery.data?.items ?? [];
  const unreadCount = alertsQuery.data?.unreadCount ?? 0;

  const toggle = (key: keyof NotificationPreferenceDto, value: boolean) => {
    updatePrefMutation.mutate({ [key]: value });
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={prefsQuery.isRefetching || alertsQuery.isRefetching}
          onRefresh={() => {
            prefsQuery.refetch().catch(() => undefined);
            alertsQuery.refetch().catch(() => undefined);
          }}
          tintColor={COLORS.primary}
        />
      }
    >
      <Card>
        <View style={styles.rowHeader}>
          <Bell size={18} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Android Notification Permission</Text>
        </View>
        <Text style={styles.mutedText}>
          Status: {hasPermission ? 'Allowed on this device' : 'Permission not granted'}
        </Text>
        <View style={styles.permActions}>
          {!hasPermission ? (
            <PrimaryButton
              label="Allow Notifications"
              onPress={() => {
                notificationsBridge
                  .requestPermission()
                  .then(setHasPermission)
                  .catch(() => undefined);
              }}
              style={styles.halfBtn}
            />
          ) : null}
          <PrimaryButton
            label="Test Alert"
            variant="secondary"
            onPress={() => {
              notificationsBridge
                .showLocalNotification(
                  'SpendWise Alert Active',
                  'Budget threshold and recurring reminders are ready.',
                  'spendwise_alerts',
                )
                .then((shown) => {
                  if (!shown) {
                    Alert.alert('Permission Needed', 'Grant notification permission first.');
                  }
                })
                .catch(() => undefined);
            }}
            style={styles.halfBtn}
          />
        </View>
      </Card>

      {prefs ? (
        <Card>
          <Text style={styles.cardTitle}>Alert Preferences</Text>
          <PrefSwitchRow
            title="80% Budget Utilization Alert"
            value={prefs.budget80Enabled}
            onChange={(v) => toggle('budget80Enabled', v)}
          />
          <PrefSwitchRow
            title="100% Budget Reached Alert"
            value={prefs.budget100Enabled}
            onChange={(v) => toggle('budget100Enabled', v)}
          />
          <PrefSwitchRow
            title="Budget Exceeded Alert"
            value={prefs.budgetExceededEnabled}
            onChange={(v) => toggle('budgetExceededEnabled', v)}
          />
          <PrefSwitchRow
            title="Recurring Transaction Reminders"
            value={prefs.recurringReminderEnabled}
            onChange={(v) => toggle('recurringReminderEnabled', v)}
          />
          <PrefSwitchRow
            title="Large Transaction Alerts"
            value={prefs.largeTransactionEnabled}
            onChange={(v) => toggle('largeTransactionEnabled', v)}
          />
          <View style={styles.thresholdRow}>
            <TextInput
              value={thresholdText}
              onChangeText={setThresholdText}
              keyboardType="decimal-pad"
              placeholder="Threshold ₹"
              placeholderTextColor={COLORS.textMuted}
              style={styles.thresholdInput}
            />
            <PrimaryButton
              label="Save Limit"
              variant="secondary"
              onPress={() => {
                const n = Number(thresholdText);
                if (Number.isFinite(n) && n > 0) {
                  updatePrefMutation.mutate({ largeTransactionThreshold: n });
                }
              }}
              style={styles.saveThreshBtn}
            />
          </View>
          <PrefSwitchRow
            title="Monthly Report Ready Alerts"
            value={prefs.monthlyReportEnabled}
            onChange={(v) => toggle('monthlyReportEnabled', v)}
          />
          <PrefSwitchRow
            title="Statement Import Completion"
            value={prefs.importCompleteEnabled}
            onChange={(v) => toggle('importCompleteEnabled', v)}
          />
          <PrefSwitchRow
            title="Duplicate Transaction Warnings"
            value={prefs.duplicateAlertEnabled}
            onChange={(v) => toggle('duplicateAlertEnabled', v)}
          />
        </Card>
      ) : null}

      <View style={styles.inboxHeader}>
        <Text style={styles.cardTitle}>Alert History</Text>
        <Badge label={`${unreadCount} Unread`} tone={unreadCount > 0 ? 'warning' : 'neutral'} />
      </View>

      {alertsQuery.error ? (
        <ErrorBanner message="Unable to load alert inbox" onRetry={() => alertsQuery.refetch()} />
      ) : alerts.length === 0 ? (
        <EmptyState
          title="No alerts yet"
          message="Budget thresholds, large transaction alerts, and recurring confirmations appear here."
        />
      ) : (
        alerts.map((alert) => (
          <Card key={alert.id} style={styles.alertCard}>
            <View style={styles.inboxHeader}>
              <Text style={styles.alertTitle}>{alert.title}</Text>
              {alert.readAt ? (
                <CheckCircle2 size={16} color={COLORS.income} />
              ) : (
                <Pressable onPress={() => markReadMutation.mutate(alert.id)}>
                  <Text style={styles.markReadLink}>Mark Read</Text>
                </Pressable>
              )}
            </View>
            <Text style={styles.alertBody}>{alert.body}</Text>
            <Text style={styles.mutedText}>{formatShortDate(alert.createdAt)}</Text>
          </Card>
        ))
      )}
    </ScrollView>
  );
}

function PrefSwitchRow({
  title,
  value,
  onChange,
}: {
  title: string;
  value: boolean;
  onChange: (next: boolean) => void;
}): React.JSX.Element {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchLabel}>{title}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: COLORS.primaryTint, false: COLORS.borderStrong }}
        thumbColor={value ? COLORS.primary : COLORS.surfaceMuted}
      />
    </View>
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
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mutedText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 4,
  },
  permActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  halfBtn: {
    flex: 1,
    minHeight: 40,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  switchLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    paddingRight: SPACING.sm,
  },
  thresholdRow: {
    flexDirection: 'row',
    gap: SPACING.xs,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  thresholdInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    minHeight: 40,
    color: COLORS.textPrimary,
  },
  saveThreshBtn: {
    minHeight: 40,
  },
  inboxHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  alertCard: {
    gap: 4,
  },
  alertTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flex: 1,
  },
  alertBody: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  markReadLink: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
