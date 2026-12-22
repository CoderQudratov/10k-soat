import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';
import { resolveMobileDeviceId, useMobileAuth } from '@/lib/auth-context';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Input } from '@/components/input';
import { Button } from '@/components/button';
import { EmptyState, LoadingState } from '@/components/states';

export function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasToken, isOnline, pendingCount, syncState, syncNow, signOut } = useMobileAuth();

  const [displayName, setDisplayName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [syncStatus, setSyncStatus] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    enabled: hasToken,
  });

  useEffect(() => {
    const p = meQuery.data?.data?.profile;
    if (!p) return;
    setDisplayName(p.displayName);
    setTimezone(p.timezone || 'UTC');
  }, [meQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      mobileApiClient.updateProfile({
        displayName: displayName.trim(),
        timezone: timezone.trim(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      await syncNow();
      const deviceId = await resolveMobileDeviceId();
      await mobileApiClient.pullSync({ deviceId });
    },
    onSuccess: async () => {
      setSyncStatus('Synced cleanly');
      await queryClient.invalidateQueries();
    },
    onError: (err) => setSyncStatus(err instanceof Error ? err.message : 'Sync failed'),
  });

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Not signed in"
          description="Sign in to manage your profile, sync status, and settings."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {meQuery.isLoading ? (
        <LoadingState />
      ) : (
        <>
          <Card style={{ gap: spacing.md }}>
            <ThemedText variant="headline">Profile</ThemedText>
            <ThemedText variant="caption" selectable>
              {meQuery.data?.data?.email}
            </ThemedText>
            <Input label="Display Name" value={displayName} onChangeText={setDisplayName} />
            <Input label="Timezone (IANA)" value={timezone} onChangeText={setTimezone} />
            <Button
              title="Save Profile"
              loading={saveMutation.isPending}
              onPress={() => saveMutation.mutate()}
            />
          </Card>

          <Card style={{ gap: spacing.sm }}>
            <ThemedText variant="headline">Cross-Device Sync</ThemedText>
            <ThemedText variant="subhead">
              {isOnline ? 'Online' : 'Offline'} · Offline queue: {pendingCount} pending
              {syncState === 'syncing' ? ' (syncing…)' : ''}
            </ThemedText>
            {syncStatus ? (
              <ThemedText variant="caption" style={{ color: colors.green700 }}>
                {syncStatus}
              </ThemedText>
            ) : null}
            <Button
              title="Sync Now"
              variant="secondary"
              disabled={!isOnline}
              loading={syncMutation.isPending || syncState === 'syncing'}
              onPress={() => syncMutation.mutate()}
            />
          </Card>

          <Card style={{ gap: spacing.sm }}>
            <Button title="Work Planner & Tasks" variant="secondary" onPress={() => router.push('/planner')} />
            <Button title="Settings & Preferences" variant="secondary" onPress={() => router.push('/settings')} />
            <Button title="Practice Journal" variant="secondary" onPress={() => router.push('/journal')} />
            <Button title="Session History" variant="secondary" onPress={() => router.push('/sessions')} />
            <Button
              title="Sign Out"
              variant="danger"
              onPress={async () => {
                await signOut();
                await queryClient.clear();
              }}
            />
          </Card>
        </>
      )}
    </ScrollView>
  );
}
