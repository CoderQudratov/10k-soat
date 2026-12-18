import { useEffect, useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { computeLiveSessionMetrics, type HydratedSessionSnapshot } from '@10k-soat/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';

export function TimerScreen() {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => new Date());

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
  });

  const activeQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => mobileApiClient.getActiveSession(),
  });

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['active-session'] });
    queryClient.invalidateQueries({ queryKey: ['skills'] });
  };

  const active = activeQuery.data?.data as HydratedSessionSnapshot | null | undefined;
  const live = active ? computeLiveSessionMetrics(active, now) : null;
  const firstSkillId = (skillsQuery.data?.data as Array<{ id: string }> | undefined)?.[0]?.id;

  return (
    <View style={styles.container}>
      {!active ? (
        <Button
          title="Start Deep Work Session (First Skill)"
          disabled={!firstSkillId}
          onPress={() =>
            firstSkillId &&
            mobileApiClient
              .startSession({
                userSkillId: firstSkillId,
                mode: 'DEEP_WORK',
                idempotencyKey: `mob-${Date.now()}`,
              })
              .then(invalidate)
          }
        />
      ) : (
        <>
          <Text>Session: {active.id}</Text>
          <Text>
            Focused: {live?.focusedSeconds ?? 0}s | Paused: {live?.pausedSeconds ?? 0}s | Break:{' '}
            {live?.breakSeconds ?? 0}s
          </Text>
          <Button title="Pause" onPress={() => mobileApiClient.pauseSession(active.id).then(invalidate)} />
          <Button title="Resume" onPress={() => mobileApiClient.resumeSession(active.id).then(invalidate)} />
          <Button title="Complete" onPress={() => mobileApiClient.completeSession(active.id).then(invalidate)} />
          <Button title="Discard" onPress={() => mobileApiClient.discardSession(active.id).then(invalidate)} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
});
