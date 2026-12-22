import React, { useState } from 'react';
import {
  GENERAL_FOCUS_SKILL_ID,
  GENERAL_FOCUS_SKILL_NAME,
  ensureGeneralFocusSkillId,
  isNetworkError,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createOfflineQueryFn, generateUuid } from '../../lib/desktop-runtime.js';
import { useDesktopApp } from '../../providers/desktop-providers.js';
import { Button, Input, Modal, Select, Textarea } from '../ui/index.js';

export function AddSessionModal({
  open,
  onClose,
  defaultSkillId,
}: {
  open: boolean;
  onClose: () => void;
  defaultSkillId?: string;
}) {
  const { client, queue, refreshPendingCount, refreshDbStats } = useDesktopApp();
  const queryClient = useQueryClient();

  const [userSkillId, setUserSkillId] = useState(defaultSkillId ?? '');
  const [mode, setMode] = useState<FocusMode>('DEEP_WORK');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: open,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });

  const skills = skillsQuery.data?.data ?? [];

  const submitMutation = useMutation({
    mutationFn: async () => {
      let targetSkillId = userSkillId || defaultSkillId || skills[0]?.id || GENERAL_FOCUS_SKILL_ID;
      if (targetSkillId === GENERAL_FOCUS_SKILL_ID && navigator.onLine) {
        try {
          targetSkillId = await ensureGeneralFocusSkillId(client);
        } catch {
          // Keep sentinel for offline queue flush resolution
        }
      }
      const mins = Math.max(1, Number(durationMinutes) || 0);
      const endedAt = new Date(`${date}T12:00:00.000Z`);
      const startedAt = new Date(endedAt.getTime() - mins * 60_000);
      const idempotencyKey = generateUuid();
      const payload = {
        userSkillId: targetSkillId,
        mode,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        breakSeconds: 0,
        pausedSeconds: 0,
        idempotencyKey,
        notes: notes.trim() || undefined,
      };

      if (!navigator.onLine) {
        await queue.enqueue({
          clientMutationId: idempotencyKey,
          operation: 'MANUAL_SESSION_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        });
        await refreshPendingCount();
        await refreshDbStats();
        return { queued: true };
      }

      try {
        await client.createManualSession(payload);
        return { queued: false };
      } catch (err) {
        if (isNetworkError(err)) {
          await queue.enqueue({
            clientMutationId: idempotencyKey,
            operation: 'MANUAL_SESSION_CREATE',
            clientTimestamp: new Date().toISOString(),
            payload,
          });
          await refreshPendingCount();
          await refreshDbStats();
          return { queued: true };
        }
        throw err;
      }
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries();
      if (res.queued) {
        setStatusMsg('Saved offline in local SQLite queue. It will sync when online.');
      } else {
        setNotes('');
        setError(null);
        setStatusMsg(null);
        onClose();
      }
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Could not save session');
    },
  });

  return (
    <Modal
      open={open}
      onClose={() => {
        setStatusMsg(null);
        setError(null);
        onClose();
      }}
      title="Log Manual Practice Session"
      subtitle="Works online and offline — queued safely in local SQLite if disconnected."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setStatusMsg(null);
          submitMutation.mutate();
        }}
      >
        <Select
          label="Skill"
          value={userSkillId || defaultSkillId || skills[0]?.id || GENERAL_FOCUS_SKILL_ID}
          onChange={(e) => setUserSkillId(e.target.value)}
        >
          <option value={GENERAL_FOCUS_SKILL_ID}>{GENERAL_FOCUS_SKILL_NAME}</option>
          {skills.map((s) => (
            <option key={s.id} value={s.id}>
              {s.customName ?? s.skill.name}
            </option>
          ))}
        </Select>

        <div className="grid grid-cols-2 gap-3">
          <Select label="Focus Mode" value={mode} onChange={(e) => setMode(e.target.value as FocusMode)}>
            <option value="DEEP_WORK">Deep Work</option>
            <option value="POMODORO">Pomodoro</option>
            <option value="FLOWTIME">Flowtime</option>
            <option value="STOPWATCH">Stopwatch</option>
            <option value="CUSTOM">Custom</option>
          </Select>
          <Input
            label="Duration (minutes)"
            type="number"
            min={1}
            max={720}
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(e.target.value)}
          />
        </div>

        <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Textarea
          label="Practice Notes (optional)"
          placeholder="What did you build, learn, or improve?"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {statusMsg ? (
          <div className="rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-3 py-2 text-[12px] text-[#2D6A43]">
            {statusMsg}
          </div>
        ) : null}
        {error ? <p className="text-[12px] text-[#CF222E]">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" loading={submitMutation.isPending}>
            Save Session
          </Button>
        </div>
      </form>
    </Modal>
  );
}
