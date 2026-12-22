'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Calendar as CalendarIcon, CheckCircle2 } from 'lucide-react';
import { formatDuration, formatLocalDateKey } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ActivityHeatmap } from '@/components/ui/heatmap';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

export default function CalendarPage() {
  const { client, hydrated, hasToken } = useApi();
  const [selectedDate, setSelectedDate] = useState(() => formatLocalDateKey());

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const d = p.get('date');
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      setSelectedDate(d);
    }
  }, []);

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', '12m'],
    queryFn: () => client.getCalendarHeatmap(),
    enabled: hydrated && hasToken,
  });

  const dayQuery = useQuery({
    queryKey: ['calendar-day', selectedDate],
    queryFn: () => client.getCalendarDay(selectedDate),
    enabled: hydrated && hasToken && Boolean(selectedDate),
  });

  const dayData = dayQuery.data?.data;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
              Practice Calendar
            </h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Inspect your full year of deliberate practice and drill down into any date.
            </p>
          </div>
          <div className="w-44">
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>
        </div>

        <Card>
          <CardHeader
            title="Annual Activity Heatmap"
            icon={<CalendarIcon className="h-4 w-4" />}
          />
          <div className="mt-4">
            {heatmapQuery.isLoading ? (
              <SkeletonCard />
            ) : heatmapQuery.isError ? (
              <ErrorState
                message="Failed to load heatmap."
                onRetry={() => heatmapQuery.refetch()}
              />
            ) : (
              <ActivityHeatmap
                days={heatmapQuery.data?.data?.days ?? []}
                weeks={52}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
              />
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title={`Activity on ${selectedDate}`}
            action={
              <Badge tone="green">
                {formatDuration(dayData?.summary.totalFocusedSeconds ?? 0)}
              </Badge>
            }
          />
          {dayQuery.isLoading ? (
            <div className="mt-4">
              <SkeletonCard />
            </div>
          ) : dayQuery.isError || !dayData ? (
            <div className="mt-4">
              <ErrorState message="Failed to load day details." onRetry={() => dayQuery.refetch()} />
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {dayData.skills.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {dayData.skills.map((sk) => (
                    <Badge key={sk.id} tone="green">
                      {sk.userSkill.customName ?? sk.userSkill.skill.name}:{' '}
                      {formatDuration(sk.totalFocusedSeconds)}
                    </Badge>
                  ))}
                </div>
              ) : null}

              <div>
                <h3 className="text-[13px] font-semibold text-[#161B22]">
                  Sessions ({dayData.sessions.length})
                </h3>
                {dayData.sessions.length === 0 ? (
                  <p className="mt-1 text-[13px] text-[#57606A]">
                    No completed sessions on this date.
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-[#EEF1F4]">
                    {dayData.sessions.map((sess) => (
                      <Link
                        key={sess.id}
                        href={`/sessions/${sess.id}`}
                        className="flex items-center justify-between py-2.5 text-[13px] hover:bg-[#F7F8FA] -mx-2 px-2 rounded-lg"
                      >
                        <span className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-[#4F9A66]" />
                          <span>{sess.notes || sess.mode.replace('_', ' ')}</span>
                        </span>
                        <Badge>{formatDuration(sess.focusedSeconds)}</Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {dayData.journals.length > 0 ? (
                <div>
                  <h3 className="text-[13px] font-semibold text-[#161B22]">
                    Journal Notes ({dayData.journals.length})
                  </h3>
                  <div className="mt-2 space-y-2">
                    {dayData.journals.map((j) => (
                      <div
                        key={j.id}
                        className="rounded-lg border border-[#EEF1F4] bg-[#F7F8FA] p-3 text-[13px]"
                      >
                        <p className="font-semibold text-[#161B22]">{j.title}</p>
                        <p className="mt-1 text-[#57606A]">{j.notes}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
