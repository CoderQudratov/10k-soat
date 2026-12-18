'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock, Plus, XCircle } from 'lucide-react';
import type { FocusMode, FocusSessionStatus } from '@10k-soat/contracts';
import { formatDuration, formatRelativeDateTime } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/states';
import { AddSessionModal } from '@/components/features/add-session-modal';

export default function SessionHistoryPage() {
  const { client, hydrated, hasToken } = useApi();
  const [userSkillId, setUserSkillId] = useState('');
  const [status, setStatus] = useState<FocusSessionStatus | ''>('');
  const [mode, setMode] = useState<FocusMode | ''>('');
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const s = p.get('userSkillId');
    if (s) setUserSkillId(s);
  }, []);

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const sessionsQuery = useInfiniteQuery({
    queryKey: ['sessions', 'history', { userSkillId, status, mode }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      client.listSessions({
        cursor: pageParam,
        limit: 20,
        userSkillId: userSkillId || undefined,
        status: status || undefined,
        mode: mode || undefined,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
    enabled: hydrated && hasToken,
  });

  const allSessions = sessionsQuery.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
              Session History
            </h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Chronological record of all focused practice blocks across Web &amp; Mobile.
            </p>
          </div>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Session
          </Button>
        </div>

        <Card>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select value={userSkillId} onChange={(e) => setUserSkillId(e.target.value)}>
              <option value="">All Skills</option>
              {(skillsQuery.data?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as FocusSessionStatus | '')}
            >
              <option value="">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="ABANDONED">Abandoned</option>
              <option value="DISCARDED">Discarded</option>
            </Select>
            <Select value={mode} onChange={(e) => setMode(e.target.value as FocusMode | '')}>
              <option value="">All Modes</option>
              <option value="POMODORO">Pomodoro</option>
              <option value="DEEP_WORK">Deep Work</option>
              <option value="FLOWTIME">Flowtime</option>
              <option value="STOPWATCH">Stopwatch</option>
              <option value="CUSTOM">Custom</option>
            </Select>
          </div>
        </Card>

        <Card padding={false}>
          {sessionsQuery.isLoading ? (
            <div className="p-5">
              <SkeletonRows count={6} />
            </div>
          ) : sessionsQuery.isError ? (
            <div className="p-5">
              <ErrorState
                message="Failed to load sessions."
                onRetry={() => sessionsQuery.refetch()}
              />
            </div>
          ) : allSessions.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Clock className="h-5 w-5" />}
                title="No practice sessions found"
                description="Start a focus timer or log a manual practice session."
                action={
                  <Link href="/focus">
                    <Button size="sm">Open Focus Timer</Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-[#EEF1F4]">
              {allSessions.map((sess, idx) => {
                const skillName =
                  sess.userSkill?.customName ?? sess.userSkill?.skill.name ?? 'Skill';
                const num = allSessions.length - idx;
                return (
                  <Link
                    key={sess.id}
                    href={`/sessions/${sess.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#F7F8FA] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {sess.status === 'COMPLETED' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#4F9A66] shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 text-[#8B949E] shrink-0" />
                      )}
                      <span className="text-[12px] text-[#8B949E] tabular-nums shrink-0">
                        #{num}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-[#161B22]">
                          {skillName}
                          {sess.notes ? `: ${sess.notes}` : ''}
                        </p>
                        <p className="text-[11px] text-[#8B949E]">
                          {sess.mode.replace('_', ' ')} · {sess.source.replace('_', ' ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <Badge tone={sess.status === 'COMPLETED' ? 'green' : 'neutral'}>
                        {formatDuration(sess.focusedSeconds)}
                      </Badge>
                      <span className="text-[12px] text-[#8B949E] tabular-nums">
                        {formatRelativeDateTime(sess.startedAt)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        {sessionsQuery.hasNextPage ? (
          <div className="flex justify-center">
            <Button
              variant="secondary"
              loading={sessionsQuery.isFetchingNextPage}
              onClick={() => sessionsQuery.fetchNextPage()}
            >
              Load Older Sessions
            </Button>
          </div>
        ) : null}
      </div>

      <AddSessionModal open={addOpen} onClose={() => setAddOpen(false)} />
    </AppShell>
  );
}
