'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Clock } from 'lucide-react';
import { formatDuration, formatTimerClock } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

export default function SessionDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken } = useApi();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [outcomes, setOutcomes] = useState('');

  const sessionQuery = useQuery({
    queryKey: ['session', id],
    queryFn: () => client.getSession(id),
    enabled: hydrated && hasToken && Boolean(id),
  });

  const journalMutation = useMutation({
    mutationFn: () =>
      client.createJournal({
        userSkillId: sessionQuery.data?.data?.userSkillId,
        focusSessionId: id,
        title: title.trim(),
        notes: notes.trim(),
        outcomes: outcomes.trim() || undefined,
        tags: [],
      }),
    onSuccess: async () => {
      setTitle('');
      setNotes('');
      setOutcomes('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['session', id] }),
        queryClient.invalidateQueries({ queryKey: ['journals'] }),
      ]);
    },
  });

  const sess = sessionQuery.data?.data;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href="/sessions"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#57606A] hover:text-[#161B22]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Session History
        </Link>

        {sessionQuery.isLoading ? (
          <SkeletonCard />
        ) : sessionQuery.isError || !sess ? (
          <ErrorState message="Session not found." onRetry={() => sessionQuery.refetch()} />
        ) : (
          <>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge tone={sess.status === 'COMPLETED' ? 'green' : 'neutral'}>
                      {sess.status}
                    </Badge>
                    <Badge>{sess.mode.replace('_', ' ')}</Badge>
                    <Badge>{sess.source.replace('_', ' ')}</Badge>
                  </div>
                  <h1 className="mt-2.5 text-[20px] font-bold text-[#161B22]">
                    {sess.userSkill?.customName ?? sess.userSkill?.skill.name ?? 'Focus Session'}
                  </h1>
                  <p className="mt-1 text-[13px] text-[#57606A] tabular-nums">
                    {new Date(sess.startedAt).toLocaleString()}
                    {sess.endedAt ? ` → ${new Date(sess.endedAt).toLocaleString()}` : ''}
                  </p>
                </div>

                {sess.userSkillId ? (
                  <Link href={`/skills/${sess.userSkillId}`}>
                    <Button variant="secondary" size="sm">
                      View Skill
                    </Button>
                  </Link>
                ) : null}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Focused</p>
                  <p className="mt-0.5 text-[16px] font-bold text-[#2D6A43] tabular-nums">
                    {formatDuration(sess.focusedSeconds)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Paused</p>
                  <p className="mt-0.5 text-[16px] font-semibold text-[#161B22] tabular-nums">
                    {formatTimerClock(sess.pausedSeconds)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Break</p>
                  <p className="mt-0.5 text-[16px] font-semibold text-[#161B22] tabular-nums">
                    {formatTimerClock(sess.breakSeconds)}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] p-3">
                  <p className="text-[11px] text-[#57606A]">Interruptions</p>
                  <p className="mt-0.5 text-[16px] font-semibold text-[#161B22] tabular-nums">
                    {sess.interruptionCount}
                  </p>
                </div>
              </div>

              {sess.notes ? (
                <div className="mt-4 rounded-xl border border-[#EEF1F4] bg-[#F7F8FA] p-3.5 text-[13px] text-[#161B22]">
                  {sess.notes}
                </div>
              ) : null}
            </Card>

            {/* Event Timeline */}
            <Card>
              <CardHeader
                title="Authoritative Event Timeline"
                icon={<Clock className="h-4 w-4" />}
              />
              <div className="mt-4 divide-y divide-[#EEF1F4]">
                {sess.events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between py-2.5 text-[13px]">
                    <span className="font-medium text-[#161B22]">{ev.eventType}</span>
                    <span className="text-[#57606A] tabular-nums">
                      {new Date(ev.occurredAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            {/* Linked Practice Journal */}
            <Card>
              <CardHeader
                title="Practice Journal Reflection"
                icon={<BookOpen className="h-4 w-4" />}
              />
              {sess.journal ? (
                <div className="mt-4 space-y-2">
                  <h3 className="text-[15px] font-semibold text-[#161B22]">{sess.journal.title}</h3>
                  <p className="text-[13px] text-[#57606A] whitespace-pre-wrap">
                    {sess.journal.notes}
                  </p>
                  {sess.journal.outcomes ? (
                    <div className="rounded-lg bg-[#EAF5ED] p-3 text-[12px] text-[#2D6A43]">
                      <strong>Outcomes:</strong> {sess.journal.outcomes}
                    </div>
                  ) : null}
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    journalMutation.mutate();
                  }}
                  className="mt-4 space-y-3"
                >
                  <Input
                    label="Reflection Title"
                    placeholder="What did you achieve in this session?"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                  <Textarea
                    label="Notes"
                    placeholder="Write detailed observations..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    required
                  />
                  <Input
                    label="Outcomes (Optional)"
                    value={outcomes}
                    onChange={(e) => setOutcomes(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={journalMutation.isPending}>
                    Attach Journal Note
                  </Button>
                </form>
              )}
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
