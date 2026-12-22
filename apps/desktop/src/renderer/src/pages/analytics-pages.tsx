import React, { useMemo, useState } from 'react';
import type { GoalType } from '@10k-soat/contracts';
import {
  formatDuration,
  formatLocalDateKey,
  shiftDateKey,
} from '@10k-soat/design-tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, Lock, Plus, Trash2 } from 'lucide-react';
import { computeValorRank, getAchievementCrest } from '@10k-soat/domain';
import { createOfflineQueryFn, getDesktopBridge } from '../lib/desktop-runtime.js';
import { useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import { ValorCrest } from '../components/ui/valor-crest.js';
import {
  ActivityHeatmap,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  JourneyStepper,
  LoadingState,
  PracticeBarChart,
  ProgressBar,
  Select,
} from '../components/ui/index.js';

export function AnalyticsPage() {
  const { client, hasToken } = useDesktopApp();
  const queryClient = useQueryClient();

  const [goalTitle, setGoalTitle] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('WEEKLY');
  const [goalMinutes, setGoalMinutes] = useState('600');
  const [trendDays, setTrendDays] = useState<7 | 30 | 90>(30);

  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('overview', 'default', () => client.getAnalyticsOverview()),
  });

  const trendsQuery = useQuery({
    queryKey: ['analytics', 'trends', trendDays],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('trends', `${trendDays}d`, () =>
      client.getAnalyticsTrends(trendDays),
    ),
  });

  const goalsQuery = useQuery({
    queryKey: ['goals', 'list'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('goals', 'list', () => client.listGoals()),
  });

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const userTz =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayKey = useMemo(() => formatLocalDateKey(new Date(), userTz), [userTz]);
  const heatmapFrom = useMemo(() => shiftDateKey(todayKey, -181), [todayKey]);

  const heatmapQuery = useQuery({
    queryKey: ['calendar', 'heatmap', heatmapFrom, todayKey],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('heatmap', '6m', () =>
      client.getCalendarHeatmap({ from: heatmapFrom, to: todayKey }),
    ),
  });

  const createGoalMutation = useMutation({
    mutationFn: () =>
      client.createGoal({
        title: goalTitle.trim(),
        type: goalType,
        targetMinutes: Math.max(10, Number(goalMinutes) || 600),
      }),
    onSuccess: async () => {
      setGoalTitle('');
      await queryClient.invalidateQueries({ queryKey: ['goals'] });
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (id: string) => client.deleteGoal(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['goals'] }),
  });

  const overview = overviewQuery.data?.data;
  const series = trendsQuery.data?.data.series ?? [];
  const goals = goalsQuery.data?.data ?? [];

  if (overviewQuery.isLoading && !overview) return <LoadingState label="Loading analytics..." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Analytics & Goals</h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          Measure consistency, weekly velocity, and deliberate practice goals.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-[12px] text-[#57606A]">Total Focused</p>
          <p className="mt-2 text-[22px] font-bold text-[#161B22] tabular-nums">
            {formatDuration(overview?.totalFocusedSeconds ?? 0)}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#57606A]">Last 7 Days</p>
          <p className="mt-2 text-[22px] font-bold text-[#2D6A43] tabular-nums">
            {formatDuration(overview?.last7DaysFocusedSeconds ?? 0)}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#57606A]">Last 30 Days</p>
          <p className="mt-2 text-[22px] font-bold text-[#161B22] tabular-nums">
            {formatDuration(overview?.last30DaysFocusedSeconds ?? 0)}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#57606A]">Completed Sessions</p>
          <p className="mt-2 text-[22px] font-bold text-[#161B22] tabular-nums">
            {overview?.totalCompletedSessions ?? 0}
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Consistency Map"
          subtitle={`${formatDuration((heatmapQuery.data?.data.days ?? []).reduce((a, d) => a + d.focusedSeconds, 0))} in the last 6 months`}
        />
        <ActivityHeatmap
          days={heatmapQuery.data?.data.days ?? []}
          weeks={26}
          referenceDateKey={todayKey}
        />
      </Card>

      <Card>
        <CardHeader
          title={`${trendDays}-Day Focused Practice Trend`}
          action={
            <div className="inline-flex items-center rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] p-0.5">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setTrendDays(d)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums cursor-pointer ${
                    trendDays === d
                      ? 'bg-white text-[#2D6A43] shadow-sm'
                      : 'text-[#57606A] hover:text-[#161B22]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          }
        />
        <PracticeBarChart
          height={180}
          data={series.map((s) => ({
            date: s.date,
            label: s.date.slice(5),
            focusedSeconds: s.focusedSeconds,
            sessionsCount: s.sessionsCount,
          }))}
        />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Skill Breakdown" />
          <div className="space-y-4">
            {(overview?.topSkills ?? []).map((sk) => (
              <div key={sk.id}>
                <div className="flex justify-between text-[13px]">
                  <span className="font-semibold text-[#161B22]">{sk.name}</span>
                  <span className="text-[#57606A] tabular-nums">
                    {formatDuration(sk.totalFocusedSeconds)} / {sk.targetHours.toLocaleString()}h
                  </span>
                </div>
                <ProgressBar value={sk.mastery.progressPercent} max={100} height="xs" className="mt-1.5" />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Practice Goals" />
          <form
            className="mb-4 grid grid-cols-12 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!goalTitle.trim()) return;
              createGoalMutation.mutate();
            }}
          >
            <div className="col-span-5">
              <Input
                placeholder="Goal title..."
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
              />
            </div>
            <div className="col-span-3">
              <Select value={goalType} onChange={(e) => setGoalType(e.target.value as GoalType)}>
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </Select>
            </div>
            <div className="col-span-2">
              <Input
                type="number"
                min={10}
                value={goalMinutes}
                onChange={(e) => setGoalMinutes(e.target.value)}
              />
            </div>
            <div className="col-span-2">
              <Button type="submit" loading={createGoalMutation.isPending} className="w-full h-10">
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </form>

          {goals.length === 0 ? (
            <EmptyState title="No custom goals yet" />
          ) : (
            <div className="space-y-3">
              {goals.map((g) => (
                <div key={g.id} className="rounded-xl border border-[#EEF1F4] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-[#161B22]">{g.title}</p>
                      <p className="text-[11px] text-[#8B949E]">
                        {g.type} · {Math.round(g.progress.actualMinutes)} / {g.targetMinutes} min (
                        {Math.round(g.progress.progressPercent)}%)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteGoalMutation.mutate(g.id)}
                      className="rounded p-1 text-[#8B949E] hover:text-[#CF222E] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ProgressBar value={g.progress.progressPercent} max={100} height="xs" className="mt-2" />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function JourneyPage() {
  const { client, hasToken } = useDesktopApp();
  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('overview', 'default', () => client.getAnalyticsOverview()),
  });
  const overview = overviewQuery.data?.data;
  const totalHours = overview?.totalFocusedHours ?? 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">10,000-Hour Journey</h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          10,000 hours is a customizable deliberate-practice target — not a scientific guarantee.
        </p>
      </div>

      <Card padding="lg">
        <div className="flex flex-wrap items-baseline justify-between gap-4 mb-4">
          <div>
            <p className="text-[12px] text-[#57606A]">Cumulative Focused Practice</p>
            <p className="mt-1 text-[34px] font-bold text-[#161B22] tabular-nums">
              {totalHours.toFixed(1)}h{' '}
              <span className="text-[16px] font-normal text-[#8B949E]">/ 10,000h</span>
            </p>
          </div>
          <Badge variant="green">{((totalHours / 10000) * 100).toFixed(2)}% complete</Badge>
        </div>
        <ProgressBar value={totalHours} max={10000} height="md" className="mb-8" />
        <JourneyStepper totalHours={totalHours} />
      </Card>
    </div>
  );
}

export function AchievementsPage() {
  const { client, hasToken } = useDesktopApp();
  const [cat, setCat] = useState<'ALL' | 'HOURS' | 'STREAK' | 'SESSIONS' | 'JOURNAL' | 'SKILLS'>('ALL');
  const query = useQuery({
    queryKey: ['achievements', 'list'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('achievements', 'list', () => client.listAchievements()),
  });
  const overviewQuery = useQuery({
    queryKey: ['analytics', 'overview'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('overview', 'default', () => client.getAnalyticsOverview()),
  });

  const items = query.data?.data ?? [];
  const unlockedCount = items.filter((a) => a.unlocked).length;
  const totalHours = overviewQuery.data?.data?.totalFocusedHours ?? 0;
  const currentStreak = overviewQuery.data?.data?.streak.currentStreak ?? 0;
  const rank = useMemo(
    () =>
      computeValorRank({
        totalFocusedHours: totalHours,
        currentStreak,
        unlockedAchievements: unlockedCount,
      }),
    [totalHours, currentStreak, unlockedCount],
  );
  const filtered = useMemo(
    () => items.filter((a) => cat === 'ALL' || a.category === cat),
    [items, cat],
  );

  if (query.isLoading && items.length === 0) return <LoadingState label="Loading achievements..." />;

  return (
    <div className="space-y-5">
      {/* Hall of Valor Hero */}
      <div className="rounded-2xl border border-[#27313E] bg-gradient-to-br from-[#161B22] via-[#1C2430] to-[#132920] p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <ValorCrest crest={rank.crest} size={64} unlocked />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7BC38F]">
                Hall of Valor · Rank {rank.tier}
              </p>
              <h1 className="mt-0.5 text-[22px] font-bold tracking-tight text-white">
                {rank.title}
              </h1>
              <p className="mt-0.5 text-[12px] text-[#CBD5E1]">{rank.motto}</p>
            </div>
          </div>
          <span className="inline-flex items-center rounded-full border border-[#3D8252] bg-[#162C1E] px-3.5 py-1 text-[12px] font-semibold text-[#A7D7B4] tabular-nums">
            {unlockedCount} / {items.length} Crests Unlocked
          </span>
        </div>
        <div className="mt-4 space-y-1.5">
          <div className="flex justify-between text-[11px] text-[#CBD5E1] tabular-nums">
            <span>
              {rank.nextTierTitle
                ? `Next: ${rank.nextTierTitle} (${rank.hoursRemaining}h remaining)`
                : 'Maximum mastery rank reached'}
            </span>
            <span className="font-semibold text-white">{rank.progressPercent}%</span>
          </div>
          <ProgressBar value={rank.progressPercent} max={100} height="xs" colorHex="#4F9A66" />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['ALL', 'HOURS', 'STREAK', 'SESSIONS', 'JOURNAL', 'SKILLS'] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`rounded-full border px-3 py-1 text-[12px] font-medium cursor-pointer ${
              cat === c
                ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
            }`}
          >
            {c === 'ALL' ? 'All' : c.charAt(0) + c.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => {
          const crest = getAchievementCrest(item.category, item.thresholdValue);
          return (
            <Card
              key={item.id}
              className={item.unlocked ? 'border-[#C8E6CE] bg-white' : 'bg-[#F7F8FA]/80 opacity-85'}
            >
              <div className="flex items-start justify-between gap-3">
                <ValorCrest crest={crest} size={50} unlocked={item.unlocked} />
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={item.unlocked ? 'green' : 'neutral'}>{item.category}</Badge>
                  {!item.unlocked ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#8B949E]">
                      <Lock className="h-3 w-3" /> Locked
                    </span>
                  ) : null}
                </div>
              </div>
              <p className="mt-3 text-[14px] font-semibold text-[#161B22]">{item.name}</p>
              <p className="mt-0.5 text-[12px] text-[#57606A]">{item.description}</p>
              <p className="mt-2 text-[11px] font-medium text-[#2D6A43]">
                {item.unlocked && item.unlockedAt
                  ? `Unlocked ${new Date(item.unlockedAt).toLocaleDateString()}`
                  : `Threshold: ${item.thresholdValue}`}
              </p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

export function CalendarPage() {
  const { client, hasToken } = useDesktopApp();
  const { params } = useRouter();

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const userTz =
    meQuery.data?.data?.profile?.timezone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    'UTC';
  const todayKey = useMemo(() => formatLocalDateKey(new Date(), userTz), [userTz]);
  const [selectedDate, setSelectedDate] = useState(params.get('date') || todayKey);
  const fromKey = useMemo(() => shiftDateKey(todayKey, -364), [todayKey]);

  const heatmapQuery = useQuery({
    queryKey: ['calendar', 'heatmap', fromKey, todayKey],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('heatmap', '1y', () =>
      client.getCalendarHeatmap({ from: fromKey, to: todayKey }),
    ),
  });

  const dayQuery = useQuery({
    queryKey: ['calendar', 'day', selectedDate],
    enabled: hasToken && Boolean(selectedDate),
    queryFn: createOfflineQueryFn('calendar-day', selectedDate, () =>
      client.getCalendarDay(selectedDate),
    ),
  });

  const dayData = dayQuery.data?.data;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Practice Calendar</h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          Click any day in the activity heatmap to inspect sessions and journal notes.
        </p>
      </div>

      <Card>
        <ActivityHeatmap
          days={heatmapQuery.data?.data.days ?? []}
          weeks={36}
          selectedDate={selectedDate}
          referenceDateKey={todayKey}
          onSelectDate={setSelectedDate}
        />
      </Card>

      <Card>
        <CardHeader
          title={`Activity on ${selectedDate}`}
          subtitle={
            dayData
              ? `${formatDuration(dayData.summary.totalFocusedSeconds)} · ${dayData.summary.sessionsCount} sessions`
              : 'Select a date above'
          }
        />
        {dayQuery.isLoading ? (
          <LoadingState label="Loading day details..." />
        ) : !dayData || dayData.sessions.length === 0 ? (
          <EmptyState title="No sessions recorded on this day" />
        ) : (
          <div className="divide-y divide-[#EEF1F4]">
            {dayData.sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between py-2.5 text-[13px]">
                <span className="font-medium text-[#161B22]">
                  {s.userSkill?.customName ?? s.userSkill?.skill.name ?? 'Practice'} ({s.mode})
                </span>
                <Badge variant="green">{formatDuration(s.focusedSeconds)}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function NotificationsPage() {
  const { client, hasToken } = useDesktopApp();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [testSentMsg, setTestSentMsg] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['notifications', 'list'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('notifications', 'list', () =>
      client.listNotifications({ limit: 40 }),
    ),
  });

  const markAllMutation = useMutation({
    mutationFn: () => client.markAllNotificationsRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markOneMutation = useMutation({
    mutationFn: (id: string) => client.markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const items = query.data?.data.items ?? [];
  const unreadCount = items.filter((n) => !n.readAt).length;
  const visibleItems = filter === 'unread' ? items.filter((n) => !n.readAt) : items;

  const sendTestAlert = () => {
    void getDesktopBridge().showNotification({
      title: '10K SOAT Desktop Reminder',
      body: 'Scheduled task reminders and focus completion alerts are active.',
    });
    setTestSentMsg('Test desktop notification sent.');
    window.setTimeout(() => setTestSentMsg(null), 3000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Notifications</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Milestones, streak alerts, and desktop task reminders.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          loading={markAllMutation.isPending}
          onClick={() => markAllMutation.mutate()}
        >
          <CheckCheck className="h-4 w-4" />
          Mark all read
        </Button>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF5ED] text-[#2D6A43]">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[13px] font-semibold text-[#161B22]">Desktop OS Reminders</p>
              <p className="text-[12px] text-[#57606A]">
                Fires native notifications automatically for timed tasks and completed focus blocks.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {testSentMsg ? (
              <span className="text-[12px] font-medium text-[#2D6A43]">{testSentMsg}</span>
            ) : null}
            <Button variant="outline" size="sm" onClick={sendTestAlert}>
              <Bell className="h-3.5 w-3.5" />
              Test Desktop Alert
            </Button>
          </div>
        </div>
      </Card>

      <div className="flex items-center gap-2">
        {(
          [
            ['all', `All (${items.length})`],
            ['unread', `Unread (${unreadCount})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3.5 py-1 text-[12px] font-semibold tabular-nums cursor-pointer ${
              filter === key
                ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F7F8FA]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <Card padding="none">
        {query.isLoading && items.length === 0 ? (
          <LoadingState label="Loading notifications..." />
        ) : visibleItems.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={filter === 'unread' ? 'No unread notifications' : 'All caught up!'}
              icon={<Bell className="h-5 w-5" />}
            />
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F4]">
            {visibleItems.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-4 px-5 py-3.5 ${
                  n.readAt ? 'bg-white' : 'bg-[#F5FBF6]'
                }`}
              >
                <div>
                  <p className="text-[13px] font-semibold text-[#161B22]">{n.title}</p>
                  <p className="mt-0.5 text-[12px] text-[#57606A]">{n.body}</p>
                  <p className="mt-1 text-[11px] text-[#8B949E]">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
                {!n.readAt ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => markOneMutation.mutate(n.id)}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
