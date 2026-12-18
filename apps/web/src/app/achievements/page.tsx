'use client';

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Lock } from 'lucide-react';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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

  const all = query.data?.data ?? [];
  const unlockedCount = all.filter((a) => a.unlocked).length;

  const filtered = useMemo(
    () => all.filter((a) => cat === 'ALL' || a.category === cat),
    [all, cat],
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">Achievements</h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Deterministic milestones unlocked automatically as your focused practice compounds.
            </p>
          </div>
          <Badge tone="green">
            <Award className="h-3.5 w-3.5" />
            {unlockedCount} / {all.length} Unlocked
          </Badge>
        </div>

        <div className="flex flex-wrap gap-1 rounded-lg border border-[#E5E8EB] bg-white p-1 w-fit">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer ${
                cat === c ? 'bg-[#EAF5ED] text-[#2D6A43]' : 'text-[#57606A] hover:text-[#161B22]'
              }`}
            >
              {c === 'ALL' ? 'All' : c.charAt(0) + c.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        {query.isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : query.isError ? (
          <ErrorState message="Failed to load achievements." onRetry={() => query.refetch()} />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((ach) => (
              <Card
                key={ach.id}
                className={
                  ach.unlocked ? 'border-[#C8E6CE] bg-white' : 'bg-[#F7F8FA]/70 opacity-85'
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      ach.unlocked
                        ? 'bg-[#EAF5ED] text-[#2D6A43]'
                        : 'bg-[#ECEFF3] text-[#8B949E]'
                    }`}
                  >
                    {ach.unlocked ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                  </div>
                  <Badge tone={ach.unlocked ? 'green' : 'neutral'}>{ach.category}</Badge>
                </div>

                <h2 className="mt-3 text-[15px] font-semibold text-[#161B22]">{ach.name}</h2>
                <p className="mt-1 text-[13px] text-[#57606A]">{ach.description}</p>

                <p className="mt-3 text-[11px] text-[#8B949E] tabular-nums">
                  {ach.unlocked && ach.unlockedAt
                    ? `Unlocked ${new Date(ach.unlockedAt).toLocaleDateString()}`
                    : `Target threshold: ${ach.thresholdValue}`}
                </p>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
