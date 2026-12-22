'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, Lock } from 'lucide-react';
import { computeValorRank, getAchievementCrest } from '@10k-soat/domain';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { LinearProgress } from '@/components/ui/progress';
import { ValorCrest } from '@/components/ui/valor-crest';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

const CATEGORIES = ['ALL', 'HOURS', 'STREAK', 'SESSIONS', 'JOURNAL', 'SKILLS'] as const;

export default function AchievementsPage() {
  const { client, hydrated, hasToken } = useApi();
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>('ALL');

  const query = useQuery({
    queryKey: ['achievements'],
    queryFn: () => client.listAchievements(),
    enabled: hydrated && hasToken,
  });

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => client.getAnalyticsOverview(),
    enabled: hydrated && hasToken,
  });

  const all = query.data?.data ?? [];
  const unlockedCount = all.filter((a) => a.unlocked).length;
  const totalHours = (overviewQuery.data?.data?.totalFocusedSeconds ?? 0) / 3600;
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
    () => all.filter((a) => cat === 'ALL' || a.category === cat),
    [all, cat],
  );

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Mastery Hall of Valor Hero */}
        <div className="rounded-2xl border border-[#27313E] bg-gradient-to-br from-[#161B22] via-[#1C2430] to-[#132920] p-6 text-white shadow-[0_8px_24px_rgba(16,24,40,0.14)]">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <ValorCrest crest={rank.crest} size={68} unlocked />
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7BC38F]">
                  Hall of Valor · Rank {rank.tier}
                </p>
                <h1 className="mt-0.5 text-[24px] font-bold tracking-tight text-white">
                  {rank.title}
                </h1>
                <p className="mt-1 text-[13px] text-[#CBD5E1]">{rank.motto}</p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#3D8252] bg-[#162C1E] px-4 py-1.5 text-[12px] font-semibold text-[#A7D7B4] tabular-nums">
              <Award className="h-3.5 w-3.5" />
              {unlockedCount} / {all.length} Crests Unlocked
            </div>
          </div>

          <div className="mt-5 space-y-1.5">
            <div className="flex items-center justify-between text-[12px] text-[#CBD5E1] tabular-nums">
              <span>
                {rank.nextTierTitle
                  ? `Next: ${rank.nextTierTitle} (${rank.hoursRemaining}h remaining)`
                  : 'Maximum mastery rank reached'}
              </span>
              <span className="font-semibold text-white">{rank.progressPercent}%</span>
            </div>
            <LinearProgress percent={rank.progressPercent} color="#4F9A66" className="bg-white/10" />
          </div>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-[#E5E8EB] bg-white p-1 w-fit">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer transition-colors ${
                cat === c ? 'bg-[#EAF5ED] text-[#2D6A43]' : 'text-[#57606A] hover:text-[#161B22]'
              }`}
            >
              {c === 'ALL' ? 'All' : c.charAt(0) + c.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        {query.isLoading && all.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : query.isError && all.length === 0 ? (
          <ErrorState message="Failed to load achievements." onRetry={() => query.refetch()} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((ach) => {
              const crest = getAchievementCrest(ach.category, ach.thresholdValue);
              return (
                <Card
                  key={ach.id}
                  className={
                    ach.unlocked
                      ? 'border-[#C8E6CE] bg-white hover:shadow-[0_4px_16px_rgba(79,154,102,0.1)] transition-shadow'
                      : 'bg-[#F7F8FA]/80 opacity-85'
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <ValorCrest crest={crest} size={52} unlocked={ach.unlocked} />
                    <div className="flex flex-col items-end gap-1.5">
                      <Badge tone={ach.unlocked ? 'green' : 'neutral'}>{ach.category}</Badge>
                      {!ach.unlocked ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#8B949E]">
                          <Lock className="h-3 w-3" />
                          Locked
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <h2 className="mt-3.5 text-[15px] font-semibold text-[#161B22]">{ach.name}</h2>
                  <p className="mt-1 text-[13px] text-[#57606A]">{ach.description}</p>

                  <p className="mt-3 text-[11px] text-[#8B949E] tabular-nums">
                    {ach.unlocked && ach.unlockedAt
                      ? `Unlocked ${new Date(ach.unlockedAt).toLocaleDateString()}`
                      : `Target threshold: ${ach.thresholdValue}`}
                  </p>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
