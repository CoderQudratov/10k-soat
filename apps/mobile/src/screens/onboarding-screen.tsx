import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Input } from '@/components/input';
import { Button } from '@/components/button';

export function OnboardingScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [skillName, setSkillName] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [dailyMinutes, setDailyMinutes] = useState('60');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleFinish = async () => {
    setErrorMsg('');
    setSaving(true);
    try {
      const mins = Math.max(5, Math.min(1440, Number(dailyMinutes) || 60));
      await mobileApiClient.updateSettings({ dailyTargetMinutes: mins });
      if (skillName.trim()) {
        const created = await mobileApiClient.createUserSkill({
          customName: skillName.trim(),
          targetHours: Math.max(1, Math.min(100000, Number(targetHours) || 10000)),
        });
        await mobileApiClient.createGoal({
          userSkillId: created.data.id,
          title: 'Daily Practice Goal',
          type: 'DAILY',
          targetMinutes: mins,
        });
      }
      await queryClient.invalidateQueries();
      router.replace('/(tabs)');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.base, gap: spacing.base }}
      >
        <View>
          <ThemedText variant="title">Set Up Your Workspace</ThemedText>
          <ThemedText variant="subhead">
            10,000 hours is a customizable tracking benchmark—pick any target for your first skill.
          </ThemedText>
        </View>

        <Card style={{ gap: spacing.md }}>
          <Input
            label="First Skill Name"
            placeholder="e.g. Backend Development, Piano"
            value={skillName}
            onChangeText={setSkillName}
          />
          <Input
            label="Target Hours (1 - 100,000)"
            value={targetHours}
            onChangeText={setTargetHours}
            keyboardType="numeric"
          />
          <Input
            label="Daily Goal (Minutes)"
            value={dailyMinutes}
            onChangeText={setDailyMinutes}
            keyboardType="numeric"
          />
          {errorMsg ? (
            <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
              {errorMsg}
            </ThemedText>
          ) : null}
          <Button title="Start Practicing" loading={saving} onPress={handleFinish} />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}
