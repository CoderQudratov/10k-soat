'use client';

import { useEffect, useState } from 'react';
import { computeLiveSessionMetrics, type HydratedSessionSnapshot } from '@10k-soat/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/providers/app-providers';

export default function TimerPage() {
  const { client } = useApi();
  const queryClient = useQueryClient();
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [now, setNow] = useState(() => new Date());

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
  });

  const activeQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => client.getActiveSession(),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['active-session'] });
    queryClient.invalidateQueries({ queryKey: ['skills'] });
  };

  const startMutation = useMutation({
    mutationFn: () =>
      client.startSession({
        userSkillId: selectedSkillId,
        mode: 'DEEP_WORK',
        idempotencyKey: crypto.randomUUID(),
      }),
    onSuccess: invalidate,
  });

  const activeSession = activeQuery.data?.data as HydratedSessionSnapshot | null | undefined;
  const live = activeSession ? computeLiveSessionMetrics(activeSession, now) : null;

  const skills = (skillsQuery.data?.data as Array<{ id: string; displayName: string }>) ?? [];

  return (
    <section>
      <h1>Focus Timer Engine Verification</h1>
      {!activeSession ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <select
            value={selectedSkillId}
            onChange={(e) => setSelectedSkillId(e.target.value)}
          >
            <option value="">Select skill...</option>
            {skills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedSkillId || startMutation.isPending}
            onClick={() => startMutation.mutate()}
          >
            Start Session
          </button>
        </div>
      ) : (
        <div>
          <p>
            Active Session ID: <code>{activeSession.id}</code> ({activeSession.status})
          </p>
          <p>
            Focused: <strong>{live?.focusedSeconds ?? 0}s</strong> | Paused:{' '}
            {live?.pausedSeconds ?? 0}s | Break: {live?.breakSeconds ?? 0}s | Phase:{' '}
            {live?.phase}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => client.pauseSession(activeSession.id).then(invalidate)}>
              Pause
            </button>
            <button type="button" onClick={() => client.resumeSession(activeSession.id).then(invalidate)}>
              Resume
            </button>
            <button type="button" onClick={() => client.startBreak(activeSession.id).then(invalidate)}>
              Start Break
            </button>
            <button type="button" onClick={() => client.endBreak(activeSession.id).then(invalidate)}>
              End Break
            </button>
            <button type="button" onClick={() => client.completeSession(activeSession.id).then(invalidate)}>
              Complete
            </button>
            <button type="button" onClick={() => client.discardSession(activeSession.id).then(invalidate)}>
              Discard
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
