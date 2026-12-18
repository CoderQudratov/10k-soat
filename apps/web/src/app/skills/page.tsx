'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Layers, Play, Plus, Search } from 'lucide-react';
import { formatDuration } from '@10k-soat/design-tokens';
import type { UserSkillResponse } from '@10k-soat/api-client';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LinearProgress } from '@/components/ui/progress';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/ui/states';
import { CreateEditSkillModal } from '@/components/features/create-skill-modal';

const STATUS_TABS = ['ALL', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'] as const;

export default function MySkillsPage() {
  const { client, hydrated, hasToken } = useApi();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<UserSkillResponse | null>(null);

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const filtered = useMemo(() => {
    const list = skillsQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (q && !s.displayName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [skillsQuery.data, search, statusFilter]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">My Skills</h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Manage deliberate practice areas and customize mastery hour targets.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/skills/new">
              <Button variant="secondary" size="md">
                Full Form
              </Button>
            </Link>
            <Button
              size="md"
              onClick={() => {
                setEditingSkill(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New Skill
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E5E8EB] bg-white p-1">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-md px-3 py-1 text-[12px] font-medium cursor-pointer transition-colors ${
                  statusFilter === tab
                    ? 'bg-[#EAF5ED] text-[#2D6A43]'
                    : 'text-[#57606A] hover:text-[#161B22]'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8B949E]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter skills..."
              className="h-9 w-full rounded-lg border border-[#E5E8EB] bg-white pl-9 pr-3 text-[13px] text-[#161B22] placeholder:text-[#8B949E] focus:border-[#4F9A66] focus:outline-none"
            />
          </div>
        </div>

        {skillsQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : skillsQuery.isError ? (
          <ErrorState
            message="Failed to load skills."
            onRetry={() => skillsQuery.refetch()}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title="No matching skills"
            description="Create a skill from the curated catalog or define your own custom mastery benchmark."
            action={
              <Button
                size="sm"
                onClick={() => {
                  setEditingSkill(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Skill
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((skill) => (
              <Card key={skill.id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: skill.colorHex ?? '#4F9A66' }}
                        />
                        <Link
                          href={`/skills/${skill.id}`}
                          className="truncate text-[15px] font-semibold text-[#161B22] hover:text-[#4F9A66]"
                        >
                          {skill.displayName}
                        </Link>
                      </div>
                      <p className="mt-0.5 text-[12px] text-[#57606A]">
                        {skill.skill.category?.name ?? 'Custom Skill'} · Level{' '}
                        {skill.mastery.currentLevel} ({skill.mastery.levelTitle})
                      </p>
                    </div>
                    <Badge tone={skill.status === 'ACTIVE' ? 'green' : 'neutral'}>
                      {skill.status}
                    </Badge>
                  </div>

                  {skill.description ? (
                    <p className="mt-2 line-clamp-2 text-[12px] text-[#57606A]">
                      {skill.description}
                    </p>
                  ) : null}

                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[12px] tabular-nums">
                      <span className="font-semibold text-[#161B22]">
                        {formatDuration(skill.totalFocusedSeconds)}
                      </span>
                      <span className="text-[#57606A]">
                        {skill.mastery.progressPercent.toFixed(1)}% of{' '}
                        {skill.targetHours.toLocaleString()}h
                      </span>
                    </div>
                    <LinearProgress
                      percent={skill.mastery.progressPercent}
                      color={skill.colorHex ?? '#4F9A66'}
                      height={7}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#EEF1F4] pt-3">
                  <span className="text-[12px] text-[#8B949E] tabular-nums">
                    {skill.totalSessionsCount} sessions
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingSkill(skill);
                        setModalOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    <Link href={`/skills/${skill.id}`}>
                      <Button variant="secondary" size="sm">
                        Details
                      </Button>
                    </Link>
                    <Link href={`/focus?skillId=${skill.id}`}>
                      <Button size="sm">
                        <Play className="h-3 w-3 fill-current" />
                        Focus
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <CreateEditSkillModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        existingSkill={editingSkill}
      />
    </AppShell>
  );
}
