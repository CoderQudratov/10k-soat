'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, CalendarDays, Flame, Plus, Target, Trash2 } from 'lucide-react';
import type { GoalType } from '@10k-soat/contracts';
import { formatDuration, formatLocalDateKey, shiftDateKey } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { LinearProgress } from '@/components/ui/progress';
import { Modal } from '@/components/ui/modal';
import { PracticeBarChart } from '@/components/ui/bar-chart';
import { ActivityHeatmap } from '@/components/ui/heatmap';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/ui/states';

export default function AnalyticsPage() {
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken } = useApi();

  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('WEEKLY');
  const [goalMinutes, setGoalMinutes] = useState('300');
  const [goalSkillId, setGoalSkillId] = useState('');

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
  });

  const userTimezone = meQuery.data?.data?.profile?.timezone;
  const todayIso = formatLocalDateKey(new Date(), userTimezone);

  const heatmapQuery = useQuery({
    queryKey: ['calendar-heatmap', '6m', todayIso],
    queryFn: () =>
      client.getCalendarHeatmap({
        from: shiftDateKey(todayIso, -182),
        to: todayIso,
      }),
    enabled: hydrated && hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => client.getAnalyticsOverview(),
    enabled: hydrated && hasToken,
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics-trends', days],
    queryFn: () => client.getAnalyticsTrends(days),
    enabled: hydrated && hasToken,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: () => client.listGoals(),
    enabled: hydrated && hasToken,
  });

  const createGoalMutation = useMutation({
    mutationFn: () =>
      client.createGoal({
        title: goalTitle.trim(),
        type: goalType,
        targetMinutes: Math.max(1, Number(goalMinutes) || 60),
        userSkillId: goalSkillId || undefined,
      }),
    onSuccess: async () => {
      setGoalModalOpen(false);
      setGoalTitle('');
      await queryClient.invalidateQueries({ queryKey: ['goals'] });
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (id: string) => client.deleteGoal(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['goals'] });
    },
  });

  const chartData = useMemo(() => {
    const series = trendsQuery.data?.data?.series ?? [];
    return series.map((pt) => {
      const dt = new Date(`${pt.date}T00:00:00Z`);
      const label =
        days === 7
          ? dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
          : pt.date.slice(5);
      return {
        date: pt.date,
        label,
        focusedSeconds: pt.focusedSeconds,
        sessionsCount: pt.sessionsCount,
      };
    });
  }, [trendsQuery.data, days]);

  const periodTotalSeconds = chartData.reduce((acc, d) => acc + d.focusedSeconds, 0);
  const overview = overviewQuery.data?.data;
  const skills = skillsQuery.data?.data ?? [];
  const maxSkillSec = Math.max(1, ...skills.map((s) => s.totalFocusedSeconds));

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">Analytics</h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Consistency, practice distribution, and active goal progress.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-[#E5E8EB] bg-white p-1">
            {([7, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer ${
                  days === d ? 'bg-[#EAF5ED] text-[#2D6A43]' : 'text-[#57606A]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        {overviewQuery.isLoading && !overviewQuery.data ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : overviewQuery.isError && !overviewQuery.data ? (
          <ErrorState message="Failed to load analytics." onRetry={() => overviewQuery.refetch()} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card>
              <p className="text-[12px] text-[#57606A]">Selected {days}d Total</p>
              <p className="mt-2 text-[26px] font-bold text-[#161B22] tabular-nums">
                {formatDuration(periodTotalSeconds)}
              </p>
              <p className="mt-1 text-[12px] text-[#57606A] tabular-nums">
                Avg {formatDuration(Math.round(periodTotalSeconds / days))}/day
              </p>
            </Card>
            <Card>
              <p className="text-[12px] text-[#57606A]">Last 30 Days</p>
              <p className="mt-2 text-[26px] font-bold text-[#161B22] tabular-nums">
                {formatDuration(overview?.last30DaysFocusedSeconds ?? 0)}
              </p>
              <p className="mt-1 text-[12px] text-[#57606A] tabular-nums">
                {overview?.totalCompletedSessions ?? 0} total sessions
              </p>
            </Card>
            <Card>
              <div className="flex items-center gap-1.5 text-[12px] text-[#57606A]">
                <Flame className="h-4 w-4 text-[#D97706]" />
                Consistency Streak
              </div>
              <p className="mt-2 text-[26px] font-bold text-[#161B22] tabular-nums">
                {overview?.streak.currentStreak ?? 0} days
              </p>
              <p className="mt-1 text-[12px] text-[#57606A] tabular-nums">
                Status: {overview?.streak.status ?? 'BROKEN'} · Best:{' '}
                {overview?.streak.longestStreak ?? 0}d
              </p>
            </Card>
          </div>
        )}

        {/* GitHub-Style Consistency Map */}
        <Card>
          <CardHeader
            title="Consistency Map"
            icon={<CalendarDays className="h-4 w-4 text-[#4F9A66]" />}
            action={
              <span className="text-[12px] text-[#57606A] tabular-nums">
                {formatDuration(
                  (heatmapQuery.data?.data?.days ?? []).reduce((a, d) => a + d.focusedSeconds, 0),
                )}{' '}
                in last 6 months
              </span>
            }
          />
          <div className="mt-4">
            <ActivityHeatmap
              days={heatmapQuery.data?.data?.days ?? []}
              weeks={26}
              referenceDateKey={todayIso}
            />
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title={`Practice Volume (Last ${days} Days)`}
              icon={<BarChart3 className="h-4 w-4" />}
              action={
                <Badge tone="green">{formatDuration(periodTotalSeconds)}</Badge>
              }
            />
            <div className="mt-4">
              <PracticeBarChart data={chartData} height={190} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Time by Skill" />
            <div className="mt-4 space-y-3.5">
              {skills.length === 0 ? (
                <p className="text-[13px] text-[#57606A]">No skills tracked yet.</p>
              ) : (
                skills.slice(0, 6).map((s) => (
                  <div key={s.id} className="space-y-1">
                    <div className="flex justify-between text-[12px]">
                      <span className="font-medium text-[#161B22] truncate">{s.displayName}</span>
                      <span className="text-[#57606A] tabular-nums">
                        {formatDuration(s.totalFocusedSeconds)}
                      </span>
                    </div>
                    <LinearProgress
                      percent={(s.totalFocusedSeconds / maxSkillSec) * 100}
                      color={s.colorHex ?? '#4F9A66'}
                    />
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        {/* Goals Progress */}
        <Card>
          <CardHeader
            title="Mastery Goals"
            icon={<Target className="h-4 w-4" />}
            action={
              <Button size="sm" onClick={() => setGoalModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                New Goal
              </Button>
            }
          />
          <div className="mt-4">
            {(goalsQuery.data?.data ?? []).length === 0 ? (
              <EmptyState
                title="No active goals"
                description="Create a daily, weekly, monthly, or total-hour target to track consistency."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(goalsQuery.data?.data ?? []).map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl border border-[#EEF1F4] bg-[#F7F8FA] p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#161B22]">{g.title}</span>
                      <div className="flex items-center gap-1.5">
                        <Badge tone={g.progress.isMet ? 'green' : 'neutral'}>{g.type}</Badge>
                        <button
                          type="button"
                          aria-label={`Delete goal ${g.title}`}
                          title="Delete goal"
                          disabled={deleteGoalMutation.isPending}
                          onClick={() => deleteGoalMutation.mutate(g.id)}
                          className="rounded-md p-1 text-[#8B949E] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex justify-between text-[12px] text-[#57606A] tabular-nums">
                      <span>
                        {Math.round(g.progress.actualMinutes)}m / {g.progress.targetMinutes}m
                      </span>
                      <span className="font-semibold text-[#161B22]">
                        {g.progress.progressPercent.toFixed(0)}%
                      </span>
                    </div>
                    <LinearProgress percent={g.progress.progressPercent} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Modal open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title="Create Mastery Goal">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createGoalMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            label="Goal Title"
            placeholder="e.g. Weekly 10h Deep Work"
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Period Type"
              value={goalType}
              onChange={(e) => setGoalType(e.target.value as GoalType)}
            >
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="TOTAL_HOURS">Total Hours</option>
            </Select>
            <Input
              label="Target Minutes"
              type="number"
              min={1}
              value={goalMinutes}
              onChange={(e) => setGoalMinutes(e.target.value)}
              required
            />
          </div>
          <Select
            label="Scope to Skill (Optional)"
            value={goalSkillId}
            onChange={(e) => setGoalSkillId(e.target.value)}
          >
            <option value="">All Skills (Global)</option>
            {skills.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGoalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createGoalMutation.isPending}>
              Create Goal
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
