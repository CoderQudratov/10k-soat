import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDuration } from '@10k-soat/design-tokens';
import { computeValorRank } from '@10k-soat/domain';
import { mobileApiClient } from '@/lib/api';
import { resolveMobileDeviceId, useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Input } from '@/components/input';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/states';
import { ValorCrest } from '@/components/valor-crest';

const TIMEZONE_PRESETS = ['Asia/Tashkent', 'UTC', 'Europe/London', 'America/New_York'] as const;

const MENU_ROWS = [
  { label: 'Tasks & Weekly Plan', href: '/(tabs)/tasks' as const, icon: 'checkbox-outline' as const, bg: '#EAF5ED', tint: '#2D6A43' },
  { label: 'Practice Journal', href: '/journal' as const, icon: 'book-outline' as const, bg: '#EFF6FF', tint: '#1D4ED8' },
  { label: 'Session History', href: '/sessions' as const, icon: 'time-outline' as const, bg: '#F1F5F9', tint: '#475569' },
  { label: 'Activity Calendar', href: '/calendar' as const, icon: 'calendar-outline' as const, bg: '#CCFBF1', tint: '#0F766E' },
  { label: '10K Journey', href: '/journey' as const, icon: 'compass-outline' as const, bg: '#ECFDF5', tint: '#059669' },
  { label: 'Achievements', href: '/achievements' as const, icon: 'shield-checkmark-outline' as const, bg: '#FEF3C7', tint: '#B45309' },
  { label: 'Timer & Notification Settings', href: '/settings' as const, icon: 'settings-outline' as const, bg: '#F3F4F6', tint: '#374151' },
];

export function ProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasToken, isOnline, pendingCount, syncState, syncNow, signOut } = useMobileAuth();

  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [statusMsg, setStatusMsg] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
    enabled: hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => mobileApiClient.getAnalyticsOverview(),
    enabled: hasToken,
  });

  const achievementsQuery = useQuery({
    queryKey: ['achievements'],
    queryFn: () => mobileApiClient.listAchievements(),
    enabled: hasToken,
  });

  useEffect(() => {
    const p = meQuery.data?.data?.profile;
    if (!p) return;
    setDisplayName(p.displayName);
    setTimezone(p.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  }, [meQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      mobileApiClient.updateProfile({
        displayName: displayName.trim(),
        timezone: timezone.trim(),
      }),
    onSuccess: async () => {
      setEditing(false);
      setStatusMsg('Profile updated');
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setTimeout(() => setStatusMsg(''), 2500);
    },
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      await syncNow();
      const deviceId = await resolveMobileDeviceId();
      await mobileApiClient.pullSync({ deviceId });
    },
    onSuccess: async () => {
      setStatusMsg('All devices synced');
      await queryClient.invalidateQueries();
      setTimeout(() => setStatusMsg(''), 2500);
    },
    onError: (err) => setStatusMsg(err instanceof Error ? err.message : 'Sync failed'),
  });

  const overview = overviewQuery.data?.data;
  const unlockedCount = (achievementsQuery.data?.data ?? []).filter((a) => a.unlocked).length;
  const rank = useMemo(
    () =>
      computeValorRank({
        totalFocusedHours: overview?.totalFocusedHours ?? 0,
        currentStreak: overview?.streak.currentStreak ?? 0,
        unlockedAchievements: unlockedCount,
      }),
    [overview, unlockedCount],
  );

  if (!hasToken) {
    return (
      <View style={{ flex: 1, padding: spacing.base, justifyContent: 'center' }}>
        <EmptyState
          title="Sign in to your account"
          description="Keep your skills, tasks, focus timer, and achievements synced across all devices."
          actionTitle="Sign In"
          onAction={() => router.push('/auth/login')}
        />
      </View>
    );
  }

  const profileName = meQuery.data?.data?.profile?.displayName || 'Builder';
  const initials = profileName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {/* Profile Identity Hero */}
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View
            style={{
              width: 58,
              height: 58,
              borderRadius: 29,
              backgroundColor: colors.green50,
              borderWidth: 2,
              borderColor: colors.green100,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ThemedText variant="title" style={{ color: colors.green700 }}>
              {initials}
            </ThemedText>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText variant="headline" style={{ fontWeight: '700' }}>
              {profileName}
            </ThemedText>
            <ThemedText variant="caption" selectable>
              {meQuery.data?.data?.email ?? ''}
            </ThemedText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
              <ValorCrest crest={rank.crest} size={18} unlocked />
              <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '700' }}>
                {rank.title}
              </ThemedText>
            </View>
          </View>
          <Pressable
            onPress={() => setEditing((v) => !v)}
            style={{
              minHeight: 36,
              paddingHorizontal: spacing.md,
              borderRadius: radius.full,
              backgroundColor: colors.bgSubtle,
              justifyContent: 'center',
            }}
          >
            <ThemedText variant="caption" style={{ fontWeight: '600', color: colors.textPrimary }}>
              {editing ? 'Close' : 'Edit'}
            </ThemedText>
          </Pressable>
        </View>

        {editing ? (
          <View style={{ gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSubtle }}>
            <Input label="Display Name" value={displayName} onChangeText={setDisplayName} />
            <Input label="Timezone" value={timezone} onChangeText={setTimezone} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              <Pressable
                onPress={() =>
                  setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
                }
                style={{
                  minHeight: 34,
                  paddingHorizontal: spacing.sm + 2,
                  borderRadius: radius.full,
                  backgroundColor: colors.green50,
                  borderWidth: 1,
                  borderColor: colors.green100,
                  justifyContent: 'center',
                }}
              >
                <ThemedText variant="micro" style={{ color: colors.green700, fontWeight: '700' }}>
                  Use Phone Timezone
                </ThemedText>
              </Pressable>
              {TIMEZONE_PRESETS.map((tz) => (
                <Pressable
                  key={tz}
                  onPress={() => setTimezone(tz)}
                  style={{
                    minHeight: 34,
                    paddingHorizontal: spacing.sm + 2,
                    borderRadius: radius.full,
                    backgroundColor: timezone === tz ? colors.bgSubtle : colors.bgSurface,
                    borderWidth: 1,
                    borderColor: colors.borderDefault,
                    justifyContent: 'center',
                  }}
                >
                  <ThemedText variant="micro" style={{ color: colors.textSecondary, fontWeight: '600' }}>
                    {tz}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
            <Button
              title="Save Changes"
              loading={saveMutation.isPending}
              onPress={() => saveMutation.mutate()}
            />
          </View>
        ) : null}
      </Card>

      {/* 3 Lifetime Stats */}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Card style={{ flex: 1, alignItems: 'center', padding: spacing.md, gap: 2 }}>
          <ThemedText variant="headline" style={tabularNums}>
            {formatDuration(overview?.totalFocusedSeconds ?? 0)}
          </ThemedText>
          <ThemedText variant="micro">Focused</ThemedText>
        </Card>
        <Card style={{ flex: 1, alignItems: 'center', padding: spacing.md, gap: 2 }}>
          <ThemedText variant="headline" style={tabularNums}>
            {overview?.streak.longestStreak ?? 0}d
          </ThemedText>
          <ThemedText variant="micro">Best Streak</ThemedText>
        </Card>
        <Card style={{ flex: 1, alignItems: 'center', padding: spacing.md, gap: 2 }}>
          <ThemedText variant="headline" style={tabularNums}>
            {unlockedCount}
          </ThemedText>
          <ThemedText variant="micro">Badges</ThemedText>
        </Card>
      </View>

      {/* Compact Sync Status Row */}
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 10,
            borderCurve: 'continuous',
            backgroundColor: isOnline ? colors.green50 : '#FFF8E6',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons
            name={isOnline ? 'cloud-done-outline' : 'cloud-offline-outline'}
            size={20}
            color={isOnline ? colors.green700 : '#8A5A00'}
          />
        </View>
        <View style={{ flex: 1 }}>
          <ThemedText variant="bodyMedium" style={{ fontWeight: '600' }}>
            {statusMsg || (isOnline ? 'Synced across devices' : 'Working offline')}
          </ThemedText>
          <ThemedText variant="micro">
            {pendingCount > 0 ? `${pendingCount} change(s) queued locally` : 'Local cache active'}
          </ThemedText>
        </View>
        <Button
          title="Sync"
          size="sm"
          variant="secondary"
          disabled={!isOnline}
          loading={syncMutation.isPending || syncState === 'syncing'}
          onPress={() => syncMutation.mutate()}
        />
      </Card>

      {/* Native Inset-Grouped Workspace Menu */}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {MENU_ROWS.map((row, idx) => (
          <Pressable
            key={row.href}
            onPress={() => router.push(row.href)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm + 4,
              backgroundColor: pressed ? colors.bgSubtle : colors.bgSurface,
              borderTopWidth: idx === 0 ? 0 : 1,
              borderTopColor: colors.borderSubtle,
            })}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                borderCurve: 'continuous',
                backgroundColor: row.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={row.icon} size={18} color={row.tint} />
            </View>
            <ThemedText variant="bodyMedium" style={{ flex: 1, fontWeight: '500' }}>
              {row.label}
            </ThemedText>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ))}
      </Card>

      {/* Sign Out Row */}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <Pressable
          onPress={async () => {
            await signOut();
            await queryClient.clear();
          }}
          style={({ pressed }) => ({
            minHeight: 50,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.xs,
            backgroundColor: pressed ? '#FFF5F5' : colors.bgSurface,
          })}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.danger600} />
          <ThemedText variant="bodyMedium" style={{ color: colors.danger600, fontWeight: '600' }}>
            Sign Out
          </ThemedText>
        </Pressable>
      </Card>
    </ScrollView>
  );
}
