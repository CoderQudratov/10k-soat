import React from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDuration } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { ProgressBar } from '@/components/progress-bar';
import { ActivityHeatmap } from '@/components/activity-heatmap';
import { ErrorState, LoadingState } from '@/components/states';

export function SkillDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const skillQuery = useQuery({
    queryKey: ['skill', id],
    queryFn: () => mobileApiClient.getUserSkill(id),
    enabled: Boolean(id),
  });

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', id],
    queryFn: () => mobileApiClient.getCalendarHeatmap({ userSkillId: id }),
    enabled: Boolean(id),
  });

  const deleteMutation = useMutation({
    mutationFn: () => mobileApiClient.deleteUserSkill(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
      router.back();
    },
  });

  const skill = skillQuery.data?.data;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {skillQuery.isLoading && !skill ? (
        <LoadingState />
      ) : (skillQuery.isError || !skill) && !skill ? (
        <ErrorState message="Could not load skill details." onRetry={() => skillQuery.refetch()} />
      ) : skill ? (
        <>
          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <ThemedText variant="title">{skill.displayName}</ThemedText>
              <Badge label={`Lv.${skill.mastery.currentLevel}`} tone="green" />
            </View>
            {skill.description ? <ThemedText variant="subhead">{skill.description}</ThemedText> : null}
            <ThemedText variant="headline" style={tabularNums}>
              {formatDuration(skill.totalFocusedSeconds)}{' '}
              <ThemedText variant="subhead">/ {skill.targetHours.toLocaleString()}h</ThemedText>
            </ThemedText>
            <ProgressBar percent={skill.mastery.progressPercent} height={8} color={skill.colorHex ?? colors.green500} />
            <ThemedText variant="caption" style={tabularNums}>
              {skill.mastery.progressPercent.toFixed(2)}% complete · Next milestone:{' '}
              {skill.mastery.nextMilestoneHours ? `${skill.mastery.nextMilestoneHours}h` : 'Reached'}
            </ThemedText>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Start Focus"
                  onPress={() =>
                    router.push({ pathname: '/(tabs)/focus', params: { skillId: skill.id } })
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Edit"
                  variant="secondary"
                  onPress={() => router.push(`/modals/create-skill?skillId=${skill.id}`)}
                />
              </View>
            </View>
          </Card>

          <Card style={{ gap: spacing.sm }}>
            <ThemedText variant="headline">Activity</ThemedText>
            <ActivityHeatmap days={heatmapQuery.data?.data?.days ?? []} weeks={16} />
          </Card>

          <Button
            title="Archive / Delete Skill"
            variant="danger"
            loading={deleteMutation.isPending}
            onPress={() =>
              Alert.alert('Delete Skill', 'Historical sessions are preserved.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate() },
              ])
            }
          />
        </>
      ) : null}
    </ScrollView>
  );
}
