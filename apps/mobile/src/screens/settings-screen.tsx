import React, { useEffect, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';
import { spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Input } from '@/components/input';
import { Button } from '@/components/button';
import { LoadingState } from '@/components/states';

export function SettingsScreen() {
  const queryClient = useQueryClient();
  const [dailyTarget, setDailyTarget] = useState('60');
  const [pomodoroWork, setPomodoroWork] = useState('25');
  const [pomodoroBreak, setPomodoroBreak] = useState('5');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(true);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => mobileApiClient.getMe(),
  });

  useEffect(() => {
    const s = meQuery.data?.data?.settings;
    if (!s) return;
    setDailyTarget(String(s.dailyTargetMinutes));
    setPomodoroWork(String(s.pomodoroWorkMinutes));
    setPomodoroBreak(String(s.pomodoroBreakMinutes));
    setNotificationsEnabled(s.notificationsEnabled);
    setPushEnabled(s.pushNotificationsEnabled);
  }, [meQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      mobileApiClient.updateSettings({
        dailyTargetMinutes: Math.max(5, Math.min(1440, Number(dailyTarget) || 60)),
        pomodoroWorkMinutes: Math.max(5, Math.min(180, Number(pomodoroWork) || 25)),
        pomodoroBreakMinutes: Math.max(1, Math.min(60, Number(pomodoroBreak) || 5)),
        notificationsEnabled,
        pushNotificationsEnabled: pushEnabled,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {meQuery.isLoading ? (
        <LoadingState />
      ) : (
        <Card style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Timer &amp; Notification Settings</ThemedText>
          <Input
            label="Daily Target (Minutes)"
            value={dailyTarget}
            onChangeText={setDailyTarget}
            keyboardType="numeric"
          />
          <Input
            label="Pomodoro Work (Minutes)"
            value={pomodoroWork}
            onChangeText={setPomodoroWork}
            keyboardType="numeric"
          />
          <Input
            label="Pomodoro Break (Minutes)"
            value={pomodoroBreak}
            onChangeText={setPomodoroBreak}
            keyboardType="numeric"
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="body">In-app Notifications</ThemedText>
            <Switch value={notificationsEnabled} onValueChange={setNotificationsEnabled} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <ThemedText variant="body">Push Notifications</ThemedText>
            <Switch value={pushEnabled} onValueChange={setPushEnabled} />
          </View>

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
