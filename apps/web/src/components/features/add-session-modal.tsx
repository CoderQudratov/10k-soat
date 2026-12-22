'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  GENERAL_FOCUS_SKILL_ID,
  GENERAL_FOCUS_SKILL_NAME,
  ensureGeneralFocusSkillId,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { useApi } from '@/providers/app-providers';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AddSessionModal({
  open,
  onClose,
  defaultSkillId,
}: {
  open: boolean;
  onClose: () => void;
  defaultSkillId?: string;
}) {
  const { client, submitOffline, isOnline } = useApi();
  const queryClient = useQueryClient();

  const [userSkillId, setUserSkillId] = useState(defaultSkillId ?? '');
  const [mode, setMode] = useState<FocusMode>('DEEP_WORK');
  const [startedLocal, setStartedLocal] = useState('');
  const [endedLocal, setEndedLocal] = useState('');
  const [breakMinutes, setBreakMinutes] = useState('0');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    setStartedLocal(toLocalDateTimeInput(oneHourAgo));
    setEndedLocal(toLocalDateTimeInput(now));
    setBreakMinutes('0');
    setNotes('');
    setErrorMsg('');
    if (defaultSkillId) {
      setUserSkillId(defaultSkillId);
    } else if (skillsQuery.data?.data?.[0]?.id) {
      setUserSkillId(skillsQuery.data.data[0].id);
    } else {
      setUserSkillId(GENERAL_FOCUS_SKILL_ID);
    }
  }, [open, defaultSkillId, skillsQuery.data]);

  const mutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const start = new Date(startedLocal);
      const end = new Date(endedLocal);
      const idempotencyKey = crypto.randomUUID();
      let resolvedSkillId = userSkillId || GENERAL_FOCUS_SKILL_ID;
      if (resolvedSkillId === GENERAL_FOCUS_SKILL_ID && isOnline) {
        try {
          resolvedSkillId = await ensureGeneralFocusSkillId(client);
        } catch {
          // Keep sentinel for offline sync queue resolution
        }
      }
      const payload = {
        userSkillId: resolvedSkillId,
        mode,
        startedAt: start.toISOString(),
        endedAt: end.toISOString(),
        breakSeconds: Math.max(0, (Number(breakMinutes) || 0) * 60),
        pausedSeconds: 0,
        idempotencyKey,
        notes: notes.trim() || undefined,
      };
      return submitOffline(
        {
          clientMutationId: idempotencyKey,
          operation: 'MANUAL_SESSION_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => client.createManualSession(payload),
      );
    },
    onSuccess: async (res) => {
      if (res.status === 'queued') {
        onClose();
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['skills'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar-heatmap'] }),
        queryClient.invalidateQueries({ queryKey: ['goals'] }),
        queryClient.invalidateQueries({ queryKey: ['streaks'] }),
      ]);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to log session');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (new Date(endedLocal).getTime() <= new Date(startedLocal).getTime()) {
      setErrorMsg('End time must be after start time.');
      return;
    }
    mutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log Practice Session"
      subtitle="Add a past deliberate practice block. Overlapping sessions are rejected automatically."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Select
          label="Skill"
          value={userSkillId}
          onChange={(e) => setUserSkillId(e.target.value)}
        >
          <option value={GENERAL_FOCUS_SKILL_ID}>{GENERAL_FOCUS_SKILL_NAME}</option>
          {(skillsQuery.data?.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.displayName}
            </option>
          ))}
        </Select>

        <Select
          label="Focus Mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as FocusMode)}
        >
          <option value="DEEP_WORK">Deep Work</option>
          <option value="POMODORO">Pomodoro</option>
          <option value="FLOWTIME">Flowtime</option>
          <option value="STOPWATCH">Stopwatch</option>
          <option value="CUSTOM">Custom</option>
        </Select>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Start Time"
            type="datetime-local"
            value={startedLocal}
            onChange={(e) => setStartedLocal(e.target.value)}
            required
          />
          <Input
            label="End Time"
            type="datetime-local"
            value={endedLocal}
            onChange={(e) => setEndedLocal(e.target.value)}
            required
          />
        </div>

        <Input
          label="Break Minutes Excluded"
          type="number"
          min={0}
          max={480}
          value={breakMinutes}
          onChange={(e) => setBreakMinutes(e.target.value)}
        />

        <Textarea
          label="Session Summary / Notes"
          placeholder="What did you practice? (e.g. implement auth module)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {!isOnline ? (
          <p className="rounded-lg bg-[#FFF8E6] px-3 py-2 text-[12px] text-[#8A5A00]" role="status">
            You are offline. This session will be saved on this device and synced automatically
            when you reconnect.
          </p>
        ) : null}

        {errorMsg ? (
          <p className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]" role="alert">
            {errorMsg}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Save Session
          </Button>
        </div>
      </form>
    </Modal>
  );
}
