import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { loginSchema, type LoginInput } from '@spendwise/shared';
import { useMutation } from '@tanstack/react-query';
import { Wallet } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiClientError } from '../../api/client';
import { authApi } from '../../api/endpoints';
import { Card } from '../../components/ui/Card';
import { DEFAULT_API_ORIGIN } from '../../config/api';
import { FormInput } from '../../components/ui/FormInput';
import { PrimaryButton } from '../../components/ui/PrimaryButton';
import { ErrorBanner } from '../../components/ui/StateViews';
import type { AuthStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../state/authStore';
import { COLORS, RADII, SPACING } from '../../theme/tokens';

type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export function LoginScreen({ navigation }: Props): React.JSX.Element {
  const setSession = useAuthStore((state) => state.setSession);
  const apiOrigin = useAuthStore((state) => state.apiOrigin);
  const setApiOrigin = useAuthStore((state) => state.setApiOrigin);

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverOriginDraft, setServerOriginDraft] = useState(apiOrigin);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const loginMutation = useMutation({
    mutationFn: async (values: LoginInput) => {
      setApiOrigin(serverOriginDraft);
      return authApi.login(values);
    },
    onSuccess: async (response) => {
      await setSession(response);
    },
  });

  const errorMessage =
    loginMutation.error instanceof ApiClientError
      ? loginMutation.error.message
      : loginMutation.error instanceof Error
        ? loginMutation.error.message
        : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.logoMark}>
              <Wallet size={26} color={COLORS.primary} />
            </View>
            <Text style={styles.brand}>SpendWise</Text>
            <Text style={styles.tagline}>
              Sign in to manage your accounts, expenses, and monthly budgets
            </Text>
          </View>

          <Card>
            <Text style={styles.cardTitle}>Welcome back</Text>

            {errorMessage ? <ErrorBanner message={errorMessage} /> : null}

            <Controller
              control={control}
              name="email"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormInput
                  label="Email address"
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.email?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="password"
              render={({ field: { onChange, onBlur, value } }) => (
                <FormInput
                  label="Password"
                  placeholder="Enter your password"
                  secureTextEntry
                  autoCapitalize="none"
                  value={value}
                  onBlur={onBlur}
                  onChangeText={onChange}
                  error={errors.password?.message}
                />
              )}
            />

            <PrimaryButton
              label="Sign In"
              loading={loginMutation.isPending}
              onPress={handleSubmit((values) => loginMutation.mutate(values))}
            />

            <Pressable
              onPress={() => setShowServerConfig((prev) => !prev)}
              style={styles.serverToggle}
            >
              <Text style={styles.serverToggleText}>
                {showServerConfig ? 'Hide server settings' : 'Configure backend URL'}
              </Text>
            </Pressable>

            {showServerConfig ? (
              <FormInput
                label="Backend Server Origin"
                value={serverOriginDraft}
                onChangeText={setServerOriginDraft}
                autoCapitalize="none"
                autoCorrect={false}
                helperText={`Default server: ${DEFAULT_API_ORIGIN}`}
              />
            ) : null}
          </Card>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New to SpendWise?</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => navigation.navigate('Register')}
            >
              <Text style={styles.footerLink}>Create an account</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  header: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  logoMark: {
    width: 56,
    height: 56,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  brand: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  tagline: {
    marginTop: SPACING.xxs + 2,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 300,
  },
  cardTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
  },
  serverToggle: {
    alignSelf: 'center',
    marginTop: SPACING.md,
    paddingVertical: SPACING.xxs,
  },
  serverToggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SPACING.lg,
    gap: SPACING.xxs + 2,
  },
  footerText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
});
