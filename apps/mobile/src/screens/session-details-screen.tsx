import React from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { formatDuration, formatTimerClock } from '@10k-soat/design-tokens';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing, tabularNums } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/card';
import { Badge } from '@/components/badge';
import { Button } from '@/components/button';
import { ErrorState, LoadingState } from '@/components/states';

export function SessionDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const query = useQuery({
    queryKey: ['session', id],
    queryFn: () => mobileApiClient.getSession(id),
    enabled: Boolean(id),
  });

  const sess = query.data?.data;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xxl }}
    >
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError || !sess ? (
        <ErrorState onRetry={() => query.refetch()} />
      ) : (
        <>
          <Card style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Badge label={sess.status} tone="green" />
              <Badge label={sess.mode.replace('_', ' ')} />
            </View>
            <ThemedText variant="title">
              {sess.userSkill?.customName ?? sess.userSkill?.skill.name ?? 'Session'}
            </ThemedText>
            <ThemedText variant="caption" style={tabularNums}>
              Focused: {formatDuration(sess.focusedSeconds)} · Paused:{' '}
              {formatTimerClock(sess.pausedSeconds)} · Break:{' '}
              {formatTimerClock(sess.breakSeconds)}
            </ThemedText>
            {sess.notes ? <ThemedText variant="body">{sess.notes}</ThemedText> : null}
          </Card>

          <Card style={{ gap: spacing.sm }}>
            <ThemedText variant="headline">Event Log</ThemedText>
            {sess.events.map((ev) => (
              <View
                key={ev.id}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingVertical: spacing.xs,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.borderSubtle,
                }}
              >
                <ThemedText variant="caption" style={{ fontWeight: '600' }}>
                  {ev.eventType}
                </ThemedText>
                <ThemedText variant="micro" style={tabularNums}>
                  {new Date(ev.occurredAt).toLocaleTimeString()}
                </ThemedText>
              </View>
            ))}
          </Card>

          {sess.journal ? (
            <Card style={{ gap: spacing.xs }}>
              <ThemedText variant="headline">Linked Journal</ThemedText>
              <ThemedText variant="bodyMedium">{sess.journal.title}</ThemedText>
              <ThemedText variant="subhead">{sess.journal.notes}</ThemedText>
            </Card>
          ) : (
            <Button
              title="Attach Journal Reflection"
              variant="secondary"
              onPress={() =>
                router.push(
                  `/modals/create-journal?focusSessionId=${sess.id}&userSkillId=${sess.userSkillId}`,
                )
              }
            />
          )}
        </>
      )}
    </ScrollView>
  );
}
