import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  BarChart2,
  Bell,
  BellRing,
  ChevronRight,
  DatabaseBackup,
  FileSpreadsheet,
  Repeat,
  Sparkles,
  Tags,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card } from '../../components/ui/Card';
import type { RootStackParamList } from '../../navigation/types';
import { COLORS, RADII, SPACING } from '../../theme/tokens';

interface HubItem {
  title: string;
  subtitle: string;
  route:
    | 'Reports'
    | 'Insights'
    | 'UpiReview'
    | 'StatementImport'
    | 'RecurringTransactions'
    | 'NotificationSettings'
    | 'BackupRestore'
    | 'CategoryManager';
  icon: 'reports' | 'insights' | 'upi' | 'import' | 'recurring' | 'alerts' | 'backup' | 'categories';
}

const HUB_ITEMS: readonly HubItem[] = [
  {
    title: 'Financial Reports & Export',
    subtitle: 'Monthly, quarterly, yearly & custom reports with PDF/Excel export',
    route: 'Reports',
    icon: 'reports',
  },
  {
    title: 'Personal Financial Insights',
    subtitle: 'Deterministic spending trends, spikes & budget alerts explained',
    route: 'Insights',
    icon: 'insights',
  },
  {
    title: 'UPI Auto-Detection',
    subtitle: 'Optional Android notification listener for GPay, PhonePe & Paytm drafts',
    route: 'UpiReview',
    icon: 'upi',
  },
  {
    title: 'Bank Statement Import',
    subtitle: 'Import CSV, XLSX, or PDF statements with duplicate detection',
    route: 'StatementImport',
    icon: 'import',
  },
  {
    title: 'Recurring Transactions',
    subtitle: 'Manage daily, weekly, monthly & yearly bills, rent & salary',
    route: 'RecurringTransactions',
    icon: 'recurring',
  },
  {
    title: 'Notifications & Thresholds',
    subtitle: 'Budget 80%/100%/exceeded alerts, permissions & alert inbox',
    route: 'NotificationSettings',
    icon: 'alerts',
  },
  {
    title: 'Backup, Offline Sync & Data',
    subtitle: 'Export/restore JSON backups, sync offline queue & delete account',
    route: 'BackupRestore',
    icon: 'backup',
  },
  {
    title: 'Category Manager',
    subtitle: 'Organize default and custom income & expense categories',
    route: 'CategoryManager',
    icon: 'categories',
  },
];

function renderHubIcon(kind: HubItem['icon']): React.JSX.Element {
  switch (kind) {
    case 'reports':
      return <BarChart2 size={20} color={COLORS.primary} />;
    case 'insights':
      return <Sparkles size={20} color={COLORS.primary} />;
    case 'upi':
      return <BellRing size={20} color={COLORS.primary} />;
    case 'import':
      return <FileSpreadsheet size={20} color={COLORS.primary} />;
    case 'recurring':
      return <Repeat size={20} color={COLORS.primary} />;
    case 'alerts':
      return <Bell size={20} color={COLORS.primary} />;
    case 'backup':
      return <DatabaseBackup size={20} color={COLORS.primary} />;
    case 'categories':
      return <Tags size={20} color={COLORS.primary} />;
  }
}

export function MoreHubScreen(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Financial Intelligence & Automation</Text>
      <Text style={styles.sub}>
        Reporting, imports, recurring schedules, privacy-first UPI capture, and backup tools.
      </Text>

      <View style={styles.list}>
        {HUB_ITEMS.map((item) => (
          <Pressable
            key={item.route}
            accessibilityRole="button"
            onPress={() => navigation.navigate(item.route)}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Card style={styles.rowCard}>
              <View style={styles.iconBox}>{renderHubIcon(item.icon)}</View>
              <View style={styles.textCol}>
                <Text style={styles.title}>{item.title}</Text>
                <Text style={styles.subtitle}>{item.subtitle}</Text>
              </View>
              <ChevronRight size={18} color={COLORS.textMuted} />
            </Card>
          </Pressable>
        ))}
      </View>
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
    paddingBottom: SPACING.xxl,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  sub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 4,
    marginBottom: SPACING.md,
  },
  list: {
    gap: SPACING.sm,
  },
  pressed: {
    opacity: 0.85,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
});
