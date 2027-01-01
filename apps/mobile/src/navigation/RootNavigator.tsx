import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  PieChart,
  Wallet,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Alert, AppState, Pressable, StyleSheet, View } from 'react-native';
import { authApi } from '../api/endpoints';
import { queryKeys } from '../api/queryKeys';
import { LoadingState } from '../components/ui/StateViews';
import { AccountDetailScreen } from '../screens/accounts/AccountDetailScreen';
import { AccountFormScreen } from '../screens/accounts/AccountFormScreen';
import { AccountsScreen } from '../screens/accounts/AccountsScreen';
import { AnalyticsScreen } from '../screens/analytics/AnalyticsScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { RegisterScreen } from '../screens/auth/RegisterScreen';
import { BackupRestoreScreen } from '../screens/backup/BackupRestoreScreen';
import { BudgetFormScreen } from '../screens/budgets/BudgetFormScreen';
import { BudgetsScreen } from '../screens/budgets/BudgetsScreen';
import { CategoryManagerScreen } from '../screens/categories/CategoryManagerScreen';
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { StatementImportScreen } from '../screens/import/StatementImportScreen';
import { InsightsScreen } from '../screens/insights/InsightsScreen';
import { MoreHubScreen } from '../screens/more/MoreHubScreen';
import { NotificationSettingsScreen } from '../screens/notifications/NotificationSettingsScreen';
import { RecurringFormScreen } from '../screens/recurring/RecurringFormScreen';
import { RecurringTransactionsScreen } from '../screens/recurring/RecurringTransactionsScreen';
import { ReportsScreen } from '../screens/reports/ReportsScreen';
import { TransactionDetailScreen } from '../screens/transactions/TransactionDetailScreen';
import { TransactionFormScreen } from '../screens/transactions/TransactionFormScreen';
import { TransactionsScreen } from '../screens/transactions/TransactionsScreen';
import { UpiReviewScreen } from '../screens/upi/UpiReviewScreen';
import { useAuthStore } from '../state/authStore';
import { upiBridge } from '../native/upi';
import { processAutoDetectedDrafts } from '../storage/autoUpiRecorder';
import { syncOfflineQueueNow } from '../storage/offlineQueue';
import { COLORS, SPACING } from '../theme/tokens';
import type {
  AuthStackParamList,
  MainTabParamList,
  RootStackParamList,
} from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainTabs = createBottomTabNavigator<MainTabParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();

function renderTabIcon(
  routeName: keyof MainTabParamList,
  color: string,
  size: number,
): React.JSX.Element {
  switch (routeName) {
    case 'DashboardTab':
      return <LayoutDashboard size={size} color={color} />;
    case 'TransactionsTab':
      return <ArrowLeftRight size={size} color={color} />;
    case 'BudgetsTab':
      return <PieChart size={size} color={color} />;
    case 'AccountsTab':
      return <Wallet size={size} color={color} />;
    case 'AnalyticsTab':
      return <BarChart3 size={size} color={color} />;
  }
}

function HeaderActions(): React.JSX.Element {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const clearSession = useAuthStore((state) => state.clearSession);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const queryClient = useQueryClient();

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Do you want to sign out of SpendWise?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await authApi.logout(refreshToken);
          } catch {
            // Proceed clearing local token even if server unreachable
          }
          await clearSession();
          queryClient.clear();
        },
      },
    ]);
  };

  return (
    <View style={styles.headerActions}>
      <Pressable
        accessibilityLabel="Financial Intelligence Tools"
        onPress={() => navigation.navigate('MoreHub')}
        style={styles.headerIconBtn}
      >
        <LayoutGrid size={19} color={COLORS.primary} />
      </Pressable>
      <Pressable
        accessibilityLabel="Sign Out"
        onPress={handleLogout}
        style={styles.headerIconBtn}
      >
        <LogOut size={19} color={COLORS.textSecondary} />
      </Pressable>
    </View>
  );
}

function renderHeaderRight(): React.JSX.Element {
  return <HeaderActions />;
}

function MainTabsNavigator(): React.JSX.Element {
  return (
    <MainTabs.Navigator
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: COLORS.surface },
        headerTitleStyle: {
          fontWeight: '700',
          fontSize: 18,
          color: COLORS.textPrimary,
        },
        headerShadowVisible: false,
        headerRight: renderHeaderRight,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarIcon: ({ color, size }) => renderTabIcon(route.name, color, size),
      })}
    >
      <MainTabs.Screen
        name="DashboardTab"
        component={DashboardScreen}
        options={{ title: 'Dashboard', tabBarLabel: 'Home' }}
      />
      <MainTabs.Screen
        name="TransactionsTab"
        component={TransactionsScreen}
        options={{ title: 'Transactions', tabBarLabel: 'Transactions' }}
      />
      <MainTabs.Screen
        name="BudgetsTab"
        component={BudgetsScreen}
        options={{ title: 'Budgets', tabBarLabel: 'Budgets' }}
      />
      <MainTabs.Screen
        name="AccountsTab"
        component={AccountsScreen}
        options={{ title: 'Accounts', tabBarLabel: 'Accounts' }}
      />
      <MainTabs.Screen
        name="AnalyticsTab"
        component={AnalyticsScreen}
        options={{ title: 'Analytics', tabBarLabel: 'Analytics' }}
      />
    </MainTabs.Navigator>
  );
}

function AuthNavigator(): React.JSX.Element {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: COLORS.background },
      }}
    >
      <AuthStack.Screen name="Login" component={LoginScreen} />
      <AuthStack.Screen name="Register" component={RegisterScreen} />
    </AuthStack.Navigator>
  );
}

export function RootNavigator(): React.JSX.Element {
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const hydrateToken = useAuthStore((state) => state.hydrateToken);
  const setUser = useAuthStore((state) => state.setUser);
  const queryClient = useQueryClient();

  useEffect(() => {
    hydrateToken().catch(() => undefined);
  }, [hydrateToken]);

  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: authApi.me,
    enabled: isHydrated && Boolean(token),
    retry: false,
  });

  useEffect(() => {
    if (meQuery.data?.user) {
      setUser(meQuery.data.user);
    }
  }, [meQuery.data, setUser]);

  useEffect(() => {
    if (!token) return;
    const syncAndAutoRecord = () => {
      syncOfflineQueueNow(queryClient).catch(() => undefined);
      processAutoDetectedDrafts(queryClient).catch(() => undefined);
    };
    syncAndAutoRecord();
    const subApp = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        syncAndAutoRecord();
      }
    });
    const unsubUpi = upiBridge.subscribeDraftDetected(() => {
      processAutoDetectedDrafts(queryClient).catch(() => undefined);
    });
    return () => {
      subApp.remove();
      unsubUpi();
    };
  }, [queryClient, token]);

  if (!isHydrated || (token && !user && meQuery.isLoading)) {
    return <LoadingState message="Starting SpendWise..." />;
  }

  return (
    <NavigationContainer>
      {token ? (
        <RootStack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: COLORS.surface },
            headerTitleStyle: {
              fontWeight: '700',
              fontSize: 17,
              color: COLORS.textPrimary,
            },
            headerTintColor: COLORS.primary,
            headerShadowVisible: false,
          }}
        >
          <RootStack.Screen
            name="MainTabs"
            component={MainTabsNavigator}
            options={{ headerShown: false }}
          />
          <RootStack.Screen
            name="TransactionForm"
            component={TransactionFormScreen}
            options={{ title: 'Transaction' }}
          />
          <RootStack.Screen
            name="TransactionDetail"
            component={TransactionDetailScreen}
            options={{ title: 'Transaction Details' }}
          />
          <RootStack.Screen
            name="AccountForm"
            component={AccountFormScreen}
            options={{ title: 'Account' }}
          />
          <RootStack.Screen
            name="AccountDetail"
            component={AccountDetailScreen}
            options={{ title: 'Account Details' }}
          />
          <RootStack.Screen
            name="CategoryManager"
            component={CategoryManagerScreen}
            options={{ title: 'Manage Categories' }}
          />
          <RootStack.Screen
            name="BudgetForm"
            component={BudgetFormScreen}
            options={{ title: 'Budget' }}
          />
          <RootStack.Screen
            name="MoreHub"
            component={MoreHubScreen}
            options={{ title: 'Intelligence & Automation' }}
          />
          <RootStack.Screen
            name="Reports"
            component={ReportsScreen}
            options={{ title: 'Financial Reports & Export' }}
          />
          <RootStack.Screen
            name="Insights"
            component={InsightsScreen}
            options={{ title: 'Financial Insights' }}
          />
          <RootStack.Screen
            name="UpiReview"
            component={UpiReviewScreen}
            options={{ title: 'UPI Transaction Detection' }}
          />
          <RootStack.Screen
            name="StatementImport"
            component={StatementImportScreen}
            options={{ title: 'Bank Statement Import' }}
          />
          <RootStack.Screen
            name="RecurringTransactions"
            component={RecurringTransactionsScreen}
            options={{ title: 'Recurring Transactions' }}
          />
          <RootStack.Screen
            name="RecurringForm"
            component={RecurringFormScreen}
            options={{ title: 'Recurring Schedule' }}
          />
          <RootStack.Screen
            name="NotificationSettings"
            component={NotificationSettingsScreen}
            options={{ title: 'Notifications & Alerts' }}
          />
          <RootStack.Screen
            name="BackupRestore"
            component={BackupRestoreScreen}
            options={{ title: 'Backup, Sync & Data' }}
          />
        </RootStack.Navigator>
      ) : (
        <AuthNavigator />
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: SPACING.md,
    gap: SPACING.sm,
  },
  headerIconBtn: {
    padding: 4,
  },
});
