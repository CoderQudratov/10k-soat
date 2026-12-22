import React, { useState } from 'react';
import { formatDuration } from '@10k-soat/design-tokens';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Layers, Play, Plus, Trash2 } from 'lucide-react';
import { createOfflineQueryFn } from '../lib/desktop-runtime.js';
import { Link, useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  JourneyStepper,
  LoadingState,
  ProgressBar,
} from '../components/ui/index.js';
import { CreateSkillModal } from '../components/features/create-skill-modal.js';

export function SkillsPage() {
  const { client, hasToken } = useDesktopApp();
  const { navigate } = useRouter();
  const [createOpen, setCreateOpen] = useState(false);

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });

  const skills = skillsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">My Skills</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Track long-term mastery targets across every craft you are building.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          New Skill
        </Button>
      </div>

      {skillsQuery.isLoading && skills.length === 0 ? (
        <LoadingState label="Loading your skills..." />
      ) : skills.length === 0 ? (
        <EmptyState
          title="No skills tracked yet"
          description="Add your first skill and set a customizable target (default 10,000 hours)."
          icon={<Layers className="h-5 w-5" />}
          action={<Button onClick={() => setCreateOpen(true)}>Add Skill</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {skills.map((skill) => {
            const pct = Number(skill.mastery.progressPercent.toFixed(2));
            return (
              <Card key={skill.id} className="flex flex-col justify-between gap-4 hover:border-[#D0D7DE] transition-colors">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link href={`/skills/${skill.id}`} className="text-[16px] font-bold text-[#161B22] hover:text-[#2D6A43]">
                      {skill.displayName}
                    </Link>
                    <Badge variant={skill.status === 'ACTIVE' ? 'green' : 'neutral'}>
                      Lv {skill.currentLevel}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[12px] text-[#8B949E]">
                    {skill.skill.category?.name ?? 'General'} · {skill.totalSessionsCount} sessions
                  </p>
                  <div className="mt-4">
                    <div className="flex items-baseline justify-between text-[12px] tabular-nums">
                      <span className="font-semibold text-[#161B22]">
                        {formatDuration(skill.totalFocusedSeconds)}
                      </span>
                      <span className="text-[#57606A]">
                        {pct}% of {skill.targetHours.toLocaleString()}h
                      </span>
                    </div>
                    <ProgressBar
                      value={skill.mastery.progressPercent}
                      max={100}
                      height="sm"
                      colorHex={skill.colorHex ?? '#4F9A66'}
                      className="mt-2"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#EEF1F4]">
                  <Link href={`/skills/${skill.id}`} className="text-[12px] font-medium text-[#57606A] hover:text-[#161B22]">
                    View details →
                  </Link>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => navigate(`/focus?skillId=${skill.id}`)}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Focus
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <CreateSkillModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

export function SkillDetailPage({ id }: { id: string }) {
  const { client } = useDesktopApp();
  const { navigate } = useRouter();
  const queryClient = useQueryClient();

  const skillQuery = useQuery({
    queryKey: ['skills', id],
    queryFn: createOfflineQueryFn('skill', id, () => client.getUserSkill(id)),
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions', 'skill', id],
    queryFn: createOfflineQueryFn('sessions', `skill-${id}`, () =>
      client.listSessions({ userSkillId: id, limit: 20 }),
    ),
  });

  const skill = skillQuery.data?.data;
  const sessions = sessionsQuery.data?.data ?? [];
  const [targetHoursDraft, setTargetHoursDraft] = useState('');

  const updateMutation = useMutation({
    mutationFn: () =>
      client.updateUserSkill(id, {
        targetHours: Math.max(1, Number(targetHoursDraft) || skill?.targetHours || 10000),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => client.deleteUserSkill(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
      navigate('/skills', { replace: true });
    },
  });

  if (skillQuery.isLoading && !skill) return <LoadingState label="Loading skill..." />;
  if (!skill) {
    return (
      <EmptyState
        title="Skill not found"
        action={<Button onClick={() => navigate('/skills')}>Back to My Skills</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={() => navigate('/skills')}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Skills
          </Button>
          <div>
            <h1 className="text-[22px] font-bold text-[#161B22]">{skill.displayName}</h1>
            <p className="text-[12px] text-[#57606A]">
              {skill.skill.category?.name ?? 'General'} · Level {skill.currentLevel}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => navigate(`/focus?skillId=${skill.id}`)}>
            <Play className="h-4 w-4" />
            Start Focus
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate()}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <p className="text-[12px] text-[#57606A]">Total Focused</p>
            <p className="mt-1 text-[26px] font-bold text-[#161B22] tabular-nums">
              {formatDuration(skill.totalFocusedSeconds)}
            </p>
          </div>
          <div>
            <p className="text-[12px] text-[#57606A]">Mastery Progress</p>
            <p className="mt-1 text-[26px] font-bold text-[#2D6A43] tabular-nums">
              {skill.mastery.progressPercent.toFixed(2)}%
            </p>
          </div>
          <div className="flex items-end gap-2">
            <Input
              label="Target hours"
              type="number"
              min={1}
              max={100000}
              value={targetHoursDraft || String(skill.targetHours)}
              onChange={(e) => setTargetHoursDraft(e.target.value)}
            />
            <Button
              variant="outline"
              loading={updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
              className="h-10"
            >
              Update
            </Button>
          </div>
        </div>
        <ProgressBar
          value={skill.mastery.progressPercent}
          max={100}
          height="md"
          colorHex={skill.colorHex ?? '#4F9A66'}
          className="mt-4"
        />
      </Card>

      <Card>
        <CardHeader title="Mastery Journey Milestones" />
        <JourneyStepper totalHours={skill.totalFocusedSeconds / 3600} />
      </Card>

      <Card>
        <CardHeader title="Recent Sessions for this Skill" />
        {sessions.length === 0 ? (
          <EmptyState title="No sessions yet" />
        ) : (
          <div className="divide-y divide-[#EEF1F4]">
            {sessions.map((s) => (
              <Link
                key={s.id}
                href={`/sessions/${s.id}`}
                className="flex items-center justify-between py-2.5 text-[13px] hover:bg-[#F7F8FA] rounded-lg px-2 -mx-2"
              >
                <span className="font-medium text-[#161B22]">
                  {s.notes || `${s.mode} session`}
                </span>
                <div className="flex items-center gap-2">
                  <Badge variant="green">{formatDuration(s.focusedSeconds)}</Badge>
                  <span className="text-[11px] text-[#8B949E]">
                    {new Date(s.startedAt).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
