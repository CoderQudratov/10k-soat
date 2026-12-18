'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Edit3, Flame, Play, Plus } from 'lucide-react';
import { formatDuration, formatRelativeDateTime } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LinearProgress } from '@/components/ui/progress';
import { ActivityHeatmap } from '@/components/ui/heatmap';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/ui/states';
import { AddSessionModal } from '@/components/features/add-session-modal';

export default function SkillDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { client, hydrated, hasToken } = useApi();
  const [addSessionOpen, setAddSessionOpen] = useState(false);

  const skillQuery = useQuery({
    queryKey: ['skill', id],
    queryFn: () => client.getUserSkill(id),
    enabled: hydrated && hasToken && Boolean(id),
  });

  const analyticsQuery = useQuery({
    queryKey: ['skill-analytics', id],
    queryFn: () => client.getSkillAnalytics(id),
    enabled: hydrated && hasToken && Boolean(id),
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions', { userSkillId: id, limit: 8 }],
    queryFn: () => client.listSessions({ userSkillId: id, limit: 8 }),
    enabled: hydrated && hasToken && Boolean(id),
  });

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', id],
    queryFn: () => client.getCalendarHeatmap({ userSkillId: id }),
    enabled: hydrated && hasToken && Boolean(id),
  });

  const skill = skillQuery.data?.data;
  const analytics = analyticsQuery.data?.data;
  const sessions = sessionsQuery.data?.data ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <Link
          href="/skills"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#57606A] hover:text-[#161B22]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to My Skills
        </Link>

        {skillQuery.isLoading ? (
          <SkeletonCard />
        ) : skillQuery.isError || !skill ? (
          <ErrorState message="Could not load skill." onRetry={() => skillQuery.refetch()} />
        ) : (
          <>
            {/* Skill Header Card */}
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: skill.colorHex ?? '#4F9A66' }}
                    />
                    <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
                      {skill.displayName}
                    </h1>
                    <Badge tone="green">
                      Lv.{skill.mastery.currentLevel} · {skill.mastery.levelTitle}
                    </Badge>
                  </div>
                  {skill.description ? (
                    <p className="mt-1.5 max-w-2xl text-[13px] text-[#57606A]">
                      {skill.description}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/skills/${skill.id}/edit`}>
                    <Button variant="secondary" size="md">
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </Link>
                  <Button variant="secondary" size="md" onClick={() => setAddSessionOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Add Session
                  </Button>
                  <Link href={`/focus?skillId=${skill.id}`}>
                    <Button size="md">
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Start Focus
                    </Button>
                  </Link>
                </div>
              </div>

              <div className="mt-6 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-[24px] font-bold text-[#161B22]">
                    {formatDuration(skill.totalFocusedSeconds)}{' '}
                    <span className="text-[14px] font-normal text-[#57606A]">
                      / {skill.targetHours.toLocaleString()}h target
                    </span>
                  </span>
                  <span className="text-[14px] font-semibold text-[#2D6A43]">
                    {skill.mastery.progressPercent.toFixed(2)}%
                  </span>
                </div>
                <LinearProgress
                  percent={skill.mastery.progressPercent}
                  color={skill.colorHex ?? '#4F9A66'}
                  height={9}
                />
                <div className="flex flex-wrap justify-between gap-2 pt-1 text-[12px] text-[#57606A] tabular-nums">
                  <span>Remaining: {skill.mastery.remainingHours.toLocaleString()}h</span>
                  <span>
                    Next milestone:{' '}
                    {skill.mastery.nextMilestoneHours
                      ? `${skill.mastery.nextMilestoneHours.toLocaleString()}h`
                      : 'Target reached'}
                  </span>
                  <span>
                    Projected completion:{' '}
                    {skill.mastery.projectedCompletionDate ?? 'Keep practicing to estimate'}
                  </span>
                </div>
              </div>
            </Card>

            {/* Skill Heatmap + Mode Breakdown */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Card className="lg:col-span-2">
                <CardHeader title="Skill Practice Activity" />
                <div className="mt-4">
                  <ActivityHeatmap days={heatmapQuery.data?.data?.days ?? []} weeks={26} />
                </div>
              </Card>

              <Card>
                <CardHeader
                  title="Consistency & Modes"
                  action={
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#D97706]">
                      <Flame className="h-3.5 w-3.5" />
                      {analytics?.streak.currentStreak ?? 0}d streak
                    </span>
                  }
                />
                <div className="mt-4 space-y-2.5">
                  {(analytics?.modeDistribution ?? []).length === 0 ? (
                    <p className="text-[13px] text-[#57606A]">No completed sessions yet.</p>
                  ) : (
                    analytics?.modeDistribution.map((m) => (
                      <div
                        key={m.mode}
                        className="flex items-center justify-between rounded-lg border border-[#EEF1F4] px-3 py-2 text-[13px]"
                      >
                        <span className="font-medium text-[#161B22]">
                          {m.mode.replace('_', ' ')}
                        </span>
                        <span className="text-[#57606A] tabular-nums">
                          {formatDuration(m.focusedSeconds)} ({m.sessionsCount})
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>

            {/* Skill Sessions */}
            <Card>
              <CardHeader
                title="Sessions for this Skill"
                action={
                  <Link href={`/sessions?userSkillId=${skill.id}`} className="text-[12px] text-[#4F9A66] hover:underline">
                    View all
                  </Link>
                }
              />
              <div className="mt-4">
                {sessions.length === 0 ? (
                  <EmptyState
                    title="No sessions recorded for this skill"
                    description="Start a focus timer or log your first practice session."
                  />
                ) : (
                  <div className="divide-y divide-[#EEF1F4]">
                    {sessions.map((sess, idx) => (
                      <Link
                        key={sess.id}
                        href={`/sessions/${sess.id}`}
                        className="flex items-center justify-between gap-3 py-3 hover:bg-[#F7F8FA] -mx-2 px-2 rounded-lg"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckCircle2 className="h-4 w-4 text-[#4F9A66] shrink-0" />
                          <span className="text-[12px] text-[#8B949E] tabular-nums">
                            #{sessions.length - idx}
                          </span>
                          <span className="truncate text-[13px] font-medium text-[#161B22]">
                            {sess.notes || sess.mode.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <Badge>{formatDuration(sess.focusedSeconds)}</Badge>
                          <span className="text-[11px] text-[#8B949E] tabular-nums">
                            {formatRelativeDateTime(sess.startedAt)}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </>
        )}
      </div>

      <AddSessionModal
        open={addSessionOpen}
        onClose={() => setAddSessionOpen(false)}
        defaultSkillId={id}
      />
    </AppShell>
  );
}
