import React, { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { getOrCreateMobileDeviceIdentifier } from '@/lib/sync-storage';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Input } from '@/components/input';
import { Button } from '@/components/button';

function getPlatformEnum(): 'IOS' | 'ANDROID' | 'WEB' {
  if (Platform.OS === 'ios') return 'IOS';
  if (Platform.OS === 'android') return 'ANDROID';
  return 'WEB';
}

export function LoginScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refreshTokenPresence } = useMobileAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleLogin = async () => {
    setErrorMsg('');
    setLoading(true);
    try {
      const deviceIdentifier = await getOrCreateMobileDeviceIdentifier();
      await mobileApiClient.login({
        email: email.trim(),
        password,
        device: {
          deviceIdentifier,
          platform: getPlatformEnum(),
          name: `10K SOAT (${Platform.OS})`,
        },
      });
      await refreshTokenPresence();
      await queryClient.invalidateQueries();
      router.replace('/(tabs)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.base }}
    >
      <Card style={{ gap: spacing.md }}>
        <ThemedText variant="title">Welcome Back</ThemedText>
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        <Input
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
        />
        {errorMsg ? (
          <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
            {errorMsg}
          </ThemedText>
        ) : null}
        <Button title="Sign In" loading={loading} onPress={handleLogin} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: spacing.xs }}>
          <Link href="/auth/register">
            <ThemedText variant="caption" style={{ color: colors.green700 }}>
              Create account
            </ThemedText>
          </Link>
          <Link href="/auth/recover">
            <ThemedText variant="caption" style={{ color: colors.green700 }}>
              Forgot password?
            </ThemedText>
          </Link>
        </View>
      </Card>
    </ScrollView>
  );
}

export function RegisterScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refreshTokenPresence } = useMobileAuth();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRegister = async () => {
    setErrorMsg('');
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const deviceIdentifier = await getOrCreateMobileDeviceIdentifier();
      await mobileApiClient.register({
        displayName: displayName.trim() || 'Learner',
        email: email.trim(),
        password,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        device: {
          deviceIdentifier,
          platform: getPlatformEnum(),
          name: `10K SOAT (${Platform.OS})`,
        },
      });
      await refreshTokenPresence();
      await queryClient.invalidateQueries();
      router.replace('/onboarding');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.base }}
    >
      <Card style={{ gap: spacing.md }}>
        <ThemedText variant="title">Create Account</ThemedText>
        <Input label="Display Name" value={displayName} onChangeText={setDisplayName} placeholder="Doston" />
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <Input label="Password" value={password} onChangeText={setPassword} secureTextEntry />
        {errorMsg ? (
          <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
            {errorMsg}
          </ThemedText>
        ) : null}
        <Button title="Create Account" loading={loading} onPress={handleRegister} />
      </Card>
    </ScrollView>
  );
}

export function RecoverScreen() {
  const router = useRouter();
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async () => {
    setLoading(true);
    try {
      const res = await mobileApiClient.requestPasswordReset(email.trim());
      if (res.data.tokenPreview) setToken(res.data.tokenPreview);
      setStep('confirm');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    setLoading(true);
    try {
      await mobileApiClient.confirmPasswordReset(token.trim(), newPassword);
      router.replace('/auth/login');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.base }}
    >
      <Card style={{ gap: spacing.md }}>
        <ThemedText variant="title">Reset Password</ThemedText>
        {step === 'request' ? (
          <>
            <Input
              label="Account Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Button title="Send Reset Token" loading={loading} onPress={handleRequest} />
          </>
        ) : (
          <>
            <Input label="Reset Token" value={token} onChangeText={setToken} autoCapitalize="none" />
            <Input label="New Password" value={newPassword} onChangeText={setNewPassword} secureTextEntry />
            <Button title="Confirm Reset" loading={loading} onPress={handleConfirm} />
          </>
        )}
        {status ? (
          <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
            {status}
          </ThemedText>
        ) : null}
      </Card>
    </ScrollView>
  );
}
