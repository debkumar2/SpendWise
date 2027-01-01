import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { UpiParsedDraft } from '@spendwise/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, ShieldCheck, Trash2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { ApiClientError } from '../../api/client';
import { accountsApi, categoriesApi, transactionsApi } from '../../api/endpoints';
import { notificationsApi } from '../../api/phase3Endpoints';
import { invalidateFinanceQueries, queryKeys } from '../../api/queryKeys';
import { Card } from '../../components/ui/Card';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { Badge, EmptyState, LoadingState } from '../../components/ui/StateViews';
import { upiBridge } from '../../native/upi';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';
import { formatCurrency, formatShortDate } from '../../utils/format';

export function UpiReviewScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();

  const [permissionGranted, setPermissionGranted] = useState(false);
  const [detectionEnabled, setDetectionEnabled] = useState(false);
  const [drafts, setDrafts] = useState<UpiParsedDraft[]>([]);
  const [loadingNative, setLoadingNative] = useState(true);

  const accountsQuery = useQuery({
    queryKey: queryKeys.accounts,
    queryFn: accountsApi.list,
  });
  const categoriesQuery = useQuery({
    queryKey: queryKeys.categories(),
    queryFn: () => categoriesApi.list(),
  });

  const refreshStatusAndDrafts = useCallback(async () => {
    try {
      const [granted, enabled, pending] = await Promise.all([
        upiBridge.isNotificationAccessGranted(),
        upiBridge.isDetectionEnabled(),
        upiBridge.getPendingDrafts(),
      ]);
      setPermissionGranted(granted);
      setDetectionEnabled(enabled);
      setDrafts(pending);
    } finally {
      setLoadingNative(false);
    }
  }, []);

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
  };

  const quickConfirmMutation = useMutation({
    mutationFn: async (draft: UpiParsedDraft) => {
      const accounts = accountsQuery.data?.items ?? [];
      if (accounts.length === 0) {
        throw new Error('Create a Bank or Cash account first before confirming.');
      }
      const bankFirst = accounts.find((a) => a.type === 'BANK') ?? accounts[0]!;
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
        accountId: bankFirst.id,
        paymentMethod: 'UPI',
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
          <Text style={styles.cardTitle}>Privacy-First UPI Detection</Text>
        </View>
        <Text style={styles.bodyText}>
          When enabled, SpendWise reads payment notifications locally from supported UPI apps
          (Google Pay, PhonePe, Paytm, BHIM, Amazon Pay) to extract amount, merchant, and suggested
          category.
        </Text>
        <Text style={styles.privacyPoints}>
          • OTPs, PINs, passwords, and unrelated notifications are strictly ignored.{'\n'}
          • Complete notification text is never sent to the backend.{'\n'}
          • Nothing is recorded to your ledger without your explicit confirmation.
        </Text>
      </Card>

      <Card>
        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.cardTitle}>Enable UPI Notification Detection</Text>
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

        {!permissionGranted ? (
          <PrimaryButton
            label="Grant Android Notification Access"
            variant="secondary"
            onPress={() => {
              upiBridge.openNotificationAccessSettings().catch(() => undefined);
            }}
            style={styles.permBtn}
          />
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
