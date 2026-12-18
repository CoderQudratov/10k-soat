'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Compass } from 'lucide-react';
import { formatDuration } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { LinearProgress } from '@/components/ui/progress';
import { JourneyStepper } from '@/components/ui/journey-stepper';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/ui/states';

export default function JourneyPage() {
  const { client, hydrated, hasToken } = useApi();

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => client.getAnalyticsOverview(),
    enabled: hydrated && hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const totalHours = overviewQuery.data?.data?.totalFocusedHours ?? 0;
  const totalSeconds = overviewQuery.data?.data?.totalFocusedSeconds ?? 0;
  const skills = skillsQuery.data?.data ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">10K Journey</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Long-term deliberate practice progression. Note: 10,000 hours is a customizable benchmark,
            not a scientific guarantee of mastery.
          </p>
        </div>

        {overviewQuery.isLoading ? (
          <SkeletonCard />
        ) : overviewQuery.isError ? (
          <ErrorState message="Failed to load journey data." onRetry={() => overviewQuery.refetch()} />
        ) : (
          <Card>
            <CardHeader
              title="Cumulative Practice Milestone Track"
              icon={<Compass className="h-4 w-4" />}
              action={
                <Badge tone="green">
                  {formatDuration(totalSeconds)} ({Math.min(100, (totalHours / 10000) * 100).toFixed(2)}%
                  of 10,000h)
                </Badge>
              }
            />
            <div className="mt-6">
              <JourneyStepper totalHours={totalHours} />
            </div>
          </Card>
        )}

        <div className="space-y-3">
          <h2 className="text-[16px] font-semibold text-[#161B22]">
            Per-Skill Mastery Journeys
          </h2>

          {skillsQuery.isLoading ? (
            <SkeletonCard />
          ) : skills.length === 0 ? (
            <EmptyState
              title="No skill journeys started"
              description="Add a skill with your desired target hours to visualize milestones and projected completion."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {skills.map((s) => (
                <Card key={s.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/skills/${s.id}`}
                        className="text-[15px] font-semibold text-[#161B22] hover:text-[#4F9A66]"
                      >
                        {s.displayName}
                      </Link>
                      <p className="text-[12px] text-[#57606A]">
                        Level {s.mastery.currentLevel}: {s.mastery.levelTitle}
                      </p>
                    </div>
                    <Badge tone="green">{s.mastery.progressPercent.toFixed(1)}%</Badge>
                  </div>

                  <LinearProgress
                    percent={s.mastery.progressPercent}
                    color={s.colorHex ?? '#4F9A66'}
                    height={8}
                  />

                  <div className="flex flex-wrap justify-between gap-2 text-[12px] text-[#57606A] tabular-nums">
                    <span>
                      {formatDuration(s.totalFocusedSeconds)} / {s.targetHours.toLocaleString()}h
                    </span>
                    <span>
                      Next milestone:{' '}
                      {s.mastery.nextMilestoneHours
                        ? `${s.mastery.nextMilestoneHours.toLocaleString()}h`
                        : 'Complete'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-[#EEF1F4] pt-2.5 text-[12px] text-[#8B949E]">
                    <span>
                      30d pace: {s.mastery.dailyVelocityHours}h/day
                      {s.mastery.projectedCompletionDate
                        ? ` · Est. ${s.mastery.projectedCompletionDate}`
                        : ''}
                    </span>
                    <Link
                      href={`/skills/${s.id}`}
                      className="inline-flex items-center gap-1 font-medium text-[#4F9A66] hover:underline"
                    >
                      Inspect <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
