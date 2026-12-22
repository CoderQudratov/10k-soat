import React, { useState } from 'react';
import { Check, Compass } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createOfflineQueryFn } from '../lib/desktop-runtime.js';
import { useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import { Button, Card, Input, LoadingState } from '../components/ui/index.js';

export function OnboardingPage() {
  const { client } = useDesktopApp();
  const { navigate } = useRouter();
  const queryClient = useQueryClient();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dailyMinutes, setDailyMinutes] = useState('120');
  const [error, setError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['skills', 'catalog'],
    queryFn: createOfflineQueryFn('catalog', 'default', () => client.getSkillCatalog()),
  });

  const finishMutation = useMutation({
    mutationFn: async () => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await client.updateProfile({ timezone: tz });
      await client.updateSettings({ dailyTargetMinutes: Math.max(5, Number(dailyMinutes) || 120) });
      for (const skillId of selectedIds) {
        await client.createUserSkill({ skillId, targetHours: 10000 });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      navigate('/dashboard', { replace: true });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Setup failed');
    },
  });

  const catalog = catalogQuery.data?.data ?? [];

  const toggle = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="mx-auto max-w-2xl py-8 space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EAF5ED] text-[#2D6A43]">
          <Compass className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold text-[#161B22]">Set up your 10K SOAT workspace</h1>
          <p className="text-[13px] text-[#57606A]">
            Pick starter skills and your daily practice target. You can customize everything later.
          </p>
        </div>
      </div>

      <Card padding="lg" className="space-y-5">
        <Input
          label="Daily practice target (minutes)"
          type="number"
          min={5}
          max={720}
          value={dailyMinutes}
          onChange={(e) => setDailyMinutes(e.target.value)}
        />

        <div>
          <p className="mb-2 text-[12px] font-medium text-[#161B22]">
            Select skills to track ({selectedIds.length} selected)
          </p>
          {catalogQuery.isLoading ? (
            <LoadingState label="Loading skill catalog..." />
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {catalog.map((skill) => {
                const active = selectedIds.includes(skill.id);
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => toggle(skill.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[12px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                        : 'border-[#E5E8EB] bg-white text-[#161B22] hover:bg-[#F7F8FA]'
                    }`}
                  >
                    <span className="truncate">{skill.name}</span>
                    {active ? <Check className="h-3.5 w-3.5 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {error ? <p className="text-[12px] text-[#CF222E]">{error}</p> : null}

        <div className="flex justify-between pt-2">
          <Button variant="ghost" onClick={() => navigate('/dashboard')}>
            Skip for now
          </Button>
          <Button loading={finishMutation.isPending} onClick={() => finishMutation.mutate()}>
            Start My 10K Journey
          </Button>
        </div>
      </Card>
    </div>
  );
}
