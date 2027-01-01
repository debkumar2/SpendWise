import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { UpiParsedDraft } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, ShieldCheck, Trash2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { categoriesApi, transactionsApi } from '../../api/endpoints';
import { notificationsApi } from '../../api/phase3Endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge, EmptyState, LoadingState } from '../../components/ui/StateViews';
import { upiBridge } from '../../native/upi';
import type { RootStackParamList } from '../../navigation/types';
import {
  ensureTargetAccountForAutoRecord,
  inferPaymentMethodFromDraft,
  processAutoDetectedDrafts,
} from '../../storage/autoUpiRecorder';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency, formatShortDate } from '../../utils/format';

export function UpiReviewScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const [permissionGranted, setPermissionGranted] = useState(false);
  const [detectionEnabled, setDetectionEnabled] = useState(false);
  const [autoRecordEnabled, setAutoRecordEnabled] = useState(true);
  const [drafts, setDrafts] = useState<UpiParsedDraft[]>([]);
  const [loadingNative, setLoadingNative] = useState(true);

  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });

  const refreshStatusAndDrafts = useCallback(async () => {
    try {
      const [granted, enabled, autoRec] = await Promise.all([
        upiBridge.isNotificationAccessGranted(),
        upiBridge.isDetectionEnabled(),
        upiBridge.isAutoRecordEnabled(),
      ]);
      setPermissionGranted(granted);
      setDetectionEnabled(enabled);
      setAutoRecordEnabled(autoRec);
      if (enabled && autoRec) {
        await processAutoDetectedDrafts(queryClient);
      }
      const pending = await upiBridge.getPendingDrafts();
      setDrafts(pending);
    } finally {
      setLoadingNative(false);
    }
  }, [queryClient]);

  useFocusEffect(
    useCallback(() => {
      refreshStatusAndDrafts().catch(() => undefined);
    }, [refreshStatusAndDrafts]),
  );

  useEffect(() => {
    const subApp = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshStatusAndDrafts().catch(() => undefined);
      }
    });
    const unsubDraft = upiBridge.subscribeDraftDetected(() => {
      refreshStatusAndDrafts().catch(() => undefined);
    });
    return () => {
      subApp.remove();
      unsubDraft();
    };
  }, [refreshStatusAndDrafts]);

  const toggleDetection = async (next: boolean) => {
    await upiBridge.setDetectionEnabled(next);
    setDetectionEnabled(next);
    notificationsApi.updatePreferences({ upiDetectionEnabled: next }).catch(() => undefined);
    if (next && autoRecordEnabled) {
      await processAutoDetectedDrafts(queryClient);
      await refreshStatusAndDrafts();
    }
  };

  const toggleAutoRecord = async (next: boolean) => {
    await upiBridge.setAutoRecordEnabled(next);
    setAutoRecordEnabled(next);
    if (next && detectionEnabled) {
      await processAutoDetectedDrafts(queryClient);
      await refreshStatusAndDrafts();
    }
  };

  const quickConfirmMutation = useMutation({
    mutationFn: async (draft: UpiParsedDraft) => {
      const targetAccount = await ensureTargetAccountForAutoRecord();
      const cats = (categoriesQuery.data?.items ?? []).filter((c) => c.type === draft.type);
      const matchedCat =
        cats.find(
          (c) => c.name.toLowerCase() === draft.suggestedCategoryName.toLowerCase(),
        ) ?? cats[0];
      if (!matchedCat) {
        throw new Error('No matching category available.');
      }

      const saved = await transactionsApi.create({
        title: draft.merchant,
        merchant: draft.merchant,
        amount: draft.amount,
        type: draft.type,
        categoryId: matchedCat.id,
        accountId: targetAccount.id,
        paymentMethod: inferPaymentMethodFromDraft(draft),
        transactionDate: draft.detectedAt,
        source: 'UPI_NOTIFICATION',
        externalRef: draft.fingerprintHash,
        notes: `Detected from ${draft.appName} notification`,
      });
      await upiBridge.dismissDraft(draft.id);
      return saved;
    },
    onSuccess: async () => {
      await invalidateFinanceQueries(queryClient);
      await refreshStatusAndDrafts();
      Alert.alert('Saved', 'UPI transaction confirmed and recorded.');
    },
    onError: (err) => {
      Alert.alert(
        'Unable to Save Draft',
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Failed to save transaction',
      );
    },
  });

  const handleDismiss = async (id: string) => {
    await upiBridge.dismissDraft(id);
    await refreshStatusAndDrafts();
  };

  if (loadingNative) {
    return <LoadingState message="Checking UPI detection status..." />;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card style={styles.privacyCard}>
        <View style={styles.rowHeader}>
          <ShieldCheck size={20} color={COLORS.primary} />
          <Text style={styles.cardTitle}>Automatic UPI &amp; Bank SMS Tracking</Text>
        </View>
        <Text style={styles.bodyText}>
          When enabled, SpendWise reads payment alerts locally from UPI apps (Google Pay, PhonePe,
          Paytm, BHIM, Amazon Pay, CRED) and SMS/Bank notifications (salary credits, UPI transfers,
          and debits) to track who paid you and where you spent.
        </Text>
        <Text style={styles.privacyPoints}>
          • OTPs, PINs, passwords, collect requests, and casual chats are ignored.{'\n'}
          • Complete notification text never leaves your device.{'\n'}
          • Turn on Auto-Record below to add income &amp; expenses automatically without manual
          approval every time.
        </Text>
      </Card>

      <Card>
        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.cardTitle}>Enable Notification &amp; SMS Detection</Text>
            <Text style={styles.mutedText}>
              Android listener access: {permissionGranted ? 'Granted' : 'Not granted yet'}
            </Text>
          </View>
          <Switch
            value={detectionEnabled}
            onValueChange={(v) => {
              toggleDetection(v).catch(() => undefined);
            }}
            trackColor={{ true: COLORS.primaryTint, false: COLORS.borderStrong }}
            thumbColor={detectionEnabled ? COLORS.primary : COLORS.surfaceMuted}
          />
        </View>

        <View style={[styles.switchRow, styles.secondarySwitchRow]}>
          <View style={styles.switchInfo}>
            <Text style={styles.cardTitle}>Auto-Record Transactions Automatically</Text>
            <Text style={styles.mutedText}>
              Saves salary, received money, and expenses straight into your Primary Bank Account
              without manual confirmation.
            </Text>
          </View>
          <Switch
            value={autoRecordEnabled}
            onValueChange={(v) => {
              toggleAutoRecord(v).catch(() => undefined);
            }}
            trackColor={{ true: COLORS.primaryTint, false: COLORS.borderStrong }}
            thumbColor={autoRecordEnabled ? COLORS.primary : COLORS.surfaceMuted}
          />
        </View>

        {!permissionGranted ? (
          <View style={styles.restrictedBox}>
            <Text style={styles.restrictedTitle}>
              Android 13+ Showing "App was denied access"?
            </Text>
            <Text style={styles.restrictedSteps}>
              Because this APK was installed outside the Play Store, Android hides restricted
              notification access until unlocked once:{'\n'}
              1. Tap Grant Android Notification Access below and tap SpendWise (close the warning
              if it denies access).{'\n'}
              2. Tap Open SpendWise App Info → tap ⋮ (top-right corner) → Allow restricted
              settings.{'\n'}
              3. Return to Notification access and turn SpendWise ON, plus turn the switch above
              ON.
            </Text>
            <PrimaryButton
              label="Grant Android Notification Access"
              variant="secondary"
              onPress={() => {
                upiBridge.openNotificationAccessSettings().catch(() => undefined);
              }}
              style={styles.permBtn}
            />
            <PrimaryButton
              label="Open SpendWise App Info"
              variant="secondary"
              onPress={() => {
                Linking.openSettings().catch(() => undefined);
              }}
              style={styles.permBtn}
            />
          </View>
        ) : !detectionEnabled ? (
          <Text style={styles.enableHintText}>
            Android permission is granted — turn ON the switch above to detect incoming and
            outgoing UPI payments.
          </Text>
        ) : null}
      </Card>

      <View style={styles.sectionHeader}>
        <View style={styles.rowHeader}>
          <BellRing size={17} color={COLORS.textPrimary} />
          <Text style={styles.cardTitle}>Pending Drafts ({drafts.length})</Text>
        </View>
        <Pressable onPress={() => navigation.navigate('TransactionForm', {})}>
          <Text style={styles.manualLink}>Manual Entry</Text>
        </Pressable>
      </View>

      {drafts.length === 0 ? (
        <EmptyState
          title="No pending UPI drafts"
          message="Detected UPI payment notifications appear here for your review, edit, and confirmation."
          actionLabel="Enter Transaction Manually"
          onAction={() => navigation.navigate('TransactionForm', {})}
        />
      ) : (
        drafts.map((draft) => (
          <Card key={draft.id} style={styles.draftCard}>
            <View style={styles.draftTop}>
              <Badge label={draft.appName} tone="primary" />
              <Badge
                label={draft.type}
                tone={draft.type === 'INCOME' ? 'income' : 'expense'}
              />
            </View>
            <Text style={styles.draftMerchant}>{draft.merchant}</Text>
            <Text style={styles.draftAmount}>
              {formatCurrency(draft.amount, true)}
            </Text>
            <Text style={styles.mutedText}>
              Suggested category: {draft.suggestedCategoryName} ·{' '}
              {formatShortDate(draft.detectedAt)}
            </Text>

            <View style={styles.draftActions}>
              <Pressable
                onPress={() => quickConfirmMutation.mutate(draft)}
                disabled={quickConfirmMutation.isPending}
                style={[styles.actionBtn, styles.confirmBtn]}
              >
                <Check size={15} color={COLORS.white} />
                <Text style={styles.confirmBtnText}>Confirm</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  navigation.navigate('TransactionForm', {
                    initialType: draft.type,
                    prefillTitle: draft.merchant,
                    prefillMerchant: draft.merchant,
                    prefillAmount: draft.amount,
                    prefillCategoryName: draft.suggestedCategoryName,
                    prefillDate: draft.detectedAt,
                    prefillSource: 'UPI_NOTIFICATION',
                    prefillExternalRef: draft.fingerprintHash,
                    upiDraftId: draft.id,
                  })
                }
                style={[styles.actionBtn, styles.editBtn]}
              >
                <Text style={styles.editBtnText}>Edit First</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="Dismiss Draft"
                onPress={() => {
                  handleDismiss(draft.id).catch(() => undefined);
                }}
                style={styles.dismissBtn}
              >
                <Trash2 size={17} color={COLORS.danger} />
              </Pressable>
            </View>
          </Card>
        ))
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
  privacyCard: {
    gap: SPACING.xs,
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
  bodyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },
  privacyPoints: {
    fontSize: 12,
    color: COLORS.textMuted,
    lineHeight: 18,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  secondarySwitchRow: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  switchInfo: {
    flex: 1,
  },
  mutedText: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  permBtn: {
    marginTop: SPACING.sm,
  },
  restrictedBox: {
    marginTop: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    backgroundColor: COLORS.warningTint,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  restrictedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.warning,
    marginBottom: 4,
  },
  restrictedSteps: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  enableHintText: {
    marginTop: SPACING.sm,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primaryDark,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  manualLink: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  draftCard: {
    gap: SPACING.xs,
  },
  draftTop: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  draftMerchant: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  draftAmount: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  draftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  actionBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  confirmBtn: {
    backgroundColor: COLORS.primary,
  },
  confirmBtnText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
  },
  editBtn: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  editBtnText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  dismissBtn: {
    padding: SPACING.xs,
  },
});
