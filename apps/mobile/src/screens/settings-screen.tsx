import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FocusMode } from '@10k-soat/contracts';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { sendMobileTestNotification } from '@/lib/local-reminders';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Input } from '@/components/input';
import { Button } from '@/components/button';
import { LoadingState } from '@/components/states';

const FOCUS_MODES: Array<{ value: FocusMode; label: string }> = [
  { value: 'POMODORO', label: 'Pomodoro' },
  { value: 'DEEP_WORK', label: 'Deep Work' },
  { value: 'FLOWTIME', label: 'Flow' },
  { value: 'STOPWATCH', label: 'Stopwatch' },
  { value: 'CUSTOM', label: 'Custom' },
];

const WEEK_STARTS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Mon' },
  { value: 0, label: 'Sun' },
  { value: 6, label: 'Sat' },
];

export function SettingsScreen() {
  const queryClient = useQueryClient();
  const { isOnline, submitOffline } = useMobileAuth();

  const [defaultFocusMode, setDefaultFocusMode] = useState<FocusMode>('POMODORO');
  const [dailyTarget, setDailyTarget] = useState('60');
  const [pomodoroWork, setPomodoroWork] = useState('25');
  const [pomodoroBreak, setPomodoroBreak] = useState('5');
  const [deepWorkMinutes, setDeepWorkMinutes] = useState('50');
  const [weekStartsOn, setWeekStartsOn] = useState(1);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
  });

  useEffect(() => {
    const s = meQuery.data?.data?.settings;
    if (!s) return;
    setDefaultFocusMode(s.defaultFocusMode);
    setDailyTarget(String(s.dailyTargetMinutes));
    setPomodoroWork(String(s.pomodoroWorkMinutes));
    setPomodoroBreak(String(s.pomodoroBreakMinutes));
    setDeepWorkMinutes(String(s.deepWorkMinutes));
    setWeekStartsOn(s.weekStartsOn);
    setNotificationsEnabled(s.notificationsEnabled);
    setPushEnabled(s.pushNotificationsEnabled);
  }, [meQuery.data]);

  const saveMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const payload = {
        defaultFocusMode,
        dailyTargetMinutes: Math.max(5, Math.min(1440, Number(dailyTarget) || 60)),
        pomodoroWorkMinutes: Math.max(5, Math.min(180, Number(pomodoroWork) || 25)),
        pomodoroBreakMinutes: Math.max(1, Math.min(60, Number(pomodoroBreak) || 5)),
        deepWorkMinutes: Math.max(15, Math.min(240, Number(deepWorkMinutes) || 50)),
        weekStartsOn,
        notificationsEnabled,
        pushNotificationsEnabled: pushEnabled,
      };
      return submitOffline(
        {
          clientMutationId: `mob-settings-${Date.now()}`,
          operation: 'SETTINGS_UPDATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => mobileApiClient.updateSettings(payload),
      );
    },
    onSuccess: async (res) => {
      setStatusMsg(
        res.status === 'queued'
          ? 'Saved offline — will sync when connected.'
          : 'Settings saved across all devices.',
      );
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['me'] });
      }
      setTimeout(() => setStatusMsg(''), 3000);
    },
  });

  const handleTestNotification = async () => {
    const ok = await sendMobileTestNotification();
    setStatusMsg(ok ? 'Test reminder sent!' : 'Allow notification permission first.');
    setTimeout(() => setStatusMsg(''), 3000);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {meQuery.isLoading && !meQuery.data ? (
        <LoadingState />
      ) : (
        <Card style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Timer &amp; Goal Defaults</ThemedText>

          <View style={{ gap: spacing.xs }}>
            <ThemedText variant="caption" style={{ fontWeight: '600', color: colors.textPrimary }}>
              Default Focus Mode
            </ThemedText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                {FOCUS_MODES.map((m) => {
                  const active = defaultFocusMode === m.value;
                  return (
                    <Pressable
                      key={m.value}
                      onPress={() => setDefaultFocusMode(m.value)}
                      style={{
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs + 2,
                        borderRadius: radius.full,
                        borderWidth: 1,
                        borderColor: active ? colors.green500 : colors.borderDefault,
                        backgroundColor: active ? colors.green50 : colors.bgSurface,
                      }}
                    >
                      <ThemedText
                        variant="caption"
                        style={{
                          fontWeight: '600',
                          color: active ? colors.green700 : colors.textSecondary,
                        }}
                      >
                        {m.label}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>

          <Input
            label="Daily Target (Minutes)"
            value={dailyTarget}
            onChangeText={setDailyTarget}
            keyboardType="numeric"
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Input
                label="Pomodoro (min)"
                value={pomodoroWork}
                onChangeText={setPomodoroWork}
                keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                label="Break (min)"
                value={pomodoroBreak}
                onChangeText={setPomodoroBreak}
                keyboardType="numeric"
              />
            </View>
          </View>
          <Input
            label="Deep Work Block (Minutes)"
            value={deepWorkMinutes}
            onChangeText={setDeepWorkMinutes}
            keyboardType="numeric"
          />

          <View style={{ gap: spacing.xs }}>
            <ThemedText variant="caption" style={{ fontWeight: '600', color: colors.textPrimary }}>
              Week Starts On
            </ThemedText>
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {WEEK_STARTS.map((w) => {
                const active = weekStartsOn === w.value;
                return (
                  <Pressable
                    key={w.value}
                    onPress={() => setWeekStartsOn(w.value)}
                    style={{
                      flex: 1,
                      minHeight: 38,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: active ? colors.green500 : colors.borderDefault,
                      backgroundColor: active ? colors.green50 : colors.bgSurface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{
                        fontWeight: '600',
                        color: active ? colors.green700 : colors.textSecondary,
                      }}
                    >
                      {w.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: spacing.md, gap: spacing.sm }}>
            <ThemedText variant="headline">Notifications &amp; Reminders</ThemedText>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="body">In-app Notifications</ThemedText>
              <Switch value={notificationsEnabled} onValueChange={setNotificationsEnabled} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="body">Push &amp; Task Reminders</ThemedText>
              <Switch value={pushEnabled} onValueChange={setPushEnabled} />
            </View>
            <Button
              title="Test Reminder Notification"
              variant="secondary"
              size="sm"
              onPress={() => void handleTestNotification()}
            />
          </View>

          {!isOnline ? (
            <ThemedText variant="micro" style={{ color: '#8A5A00' }}>
              Offline mode — settings will queue locally and sync automatically.
            </ThemedText>
          ) : null}

          {statusMsg ? (
            <ThemedText variant="caption" style={{ color: colors.green700, fontWeight: '600' }}>
              {statusMsg}
            </ThemedText>
          ) : null}

          <Button
            title="Save Settings"
            loading={saveMutation.isPending}
            onPress={() => saveMutation.mutate()}
          />
        </Card>
      )}
    </ScrollView>
  );
}
