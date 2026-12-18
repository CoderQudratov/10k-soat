'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ArrowRight } from 'lucide-react';
import { useApi } from '@/providers/app-providers';
import { TenKSoatLogo } from '@/components/ui/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';

export default function OnboardingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken } = useApi();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [customSkillName, setCustomSkillName] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [dailyMinutes, setDailyMinutes] = useState('60');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (hydrated && !hasToken) router.replace('/auth/login');
  }, [hydrated, hasToken, router]);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
  });

  const catalogQuery = useQuery({
    queryKey: ['skill-catalog'],
    queryFn: () => client.getSkillCatalog(),
    enabled: hydrated && hasToken,
  });

  useEffect(() => {
    if (meQuery.data?.data?.profile) {
      setDisplayName(meQuery.data.data.profile.displayName);
      setTimezone(meQuery.data.data.profile.timezone || 'UTC');
    } else {
      setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    }
  }, [meQuery.data]);

  const finishOnboarding = async () => {
    setErrorMsg('');
    setSaving(true);
    try {
      if (displayName.trim()) {
        await client.updateProfile({
          displayName: displayName.trim(),
          timezone: timezone.trim() || 'UTC',
        });
      }

      if (selectedCatalogId || customSkillName.trim()) {
        const createdSkill = await client.createUserSkill({
          ...(selectedCatalogId ? { skillId: selectedCatalogId } : {}),
          ...(customSkillName.trim() ? { customName: customSkillName.trim() } : {}),
          targetHours: Math.max(1, Math.min(100000, Number(targetHours) || 10000)),
        });

        const mins = Math.max(5, Math.min(1440, Number(dailyMinutes) || 60));
        await client.updateSettings({ dailyTargetMinutes: mins });
        await client.createGoal({
          userSkillId: createdSkill.data.id,
          title: 'Daily Practice Target',
          type: 'DAILY',
          targetMinutes: mins,
        });
      } else {
        const mins = Math.max(5, Math.min(1440, Number(dailyMinutes) || 60));
        await client.updateSettings({ dailyTargetMinutes: mins });
      }

      await queryClient.invalidateQueries();
      router.replace('/dashboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete setup');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F8FA] px-4 py-10">
      <div className="w-full max-w-[540px] space-y-6">
        <div className="flex items-center justify-between">
          <TenKSoatLogo />
          <div className="flex items-center gap-2 text-[12px] font-medium text-[#57606A]">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] ${
                  step > n
                    ? 'bg-[#4F9A66] text-white'
                    : step === n
                      ? 'border-2 border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                      : 'border border-[#E5E8EB] bg-white text-[#8B949E]'
                }`}
              >
                {step > n ? <Check className="h-3.5 w-3.5" /> : n}
              </span>
            ))}
          </div>
        </div>

        <Card>
          {step === 1 ? (
            <div className="space-y-4">
              <div>
                <h1 className="text-[18px] font-bold text-[#161B22]">
                  Welcome! Let&apos;s set up your workspace
                </h1>
                <p className="mt-1 text-[13px] text-[#57606A]">
                  Your IANA timezone ensures streaks and daily activity split cleanly at local
                  midnight.
                </p>
              </div>
              <Input
                label="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Doston"
              />
              <Input
                label="Timezone (IANA)"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Tashkent"
                hint="Examples: UTC, America/New_York, Europe/London, Asia/Tashkent"
              />
              <div className="flex justify-end pt-2">
                <Button onClick={() => setStep(2)}>
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : step === 2 ? (
            <div className="space-y-4">
              <div>
                <h1 className="text-[18px] font-bold text-[#161B22]">
                  Choose your first skill to master
                </h1>
                <p className="mt-1 text-[13px] text-[#57606A]">
                  10,000 hours is a customizable benchmark—set any target between 1h and 100,000h.
                </p>
              </div>
              <Select
                label="Pick from Curated Catalog"
                value={selectedCatalogId}
                onChange={(e) => setSelectedCatalogId(e.target.value)}
              >
                <option value="">-- Optional: create custom skill below --</option>
                {(catalogQuery.data?.data ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Or Custom Skill Name"
                placeholder="e.g. Backend Development, Chess, Piano"
                value={customSkillName}
                onChange={(e) => setCustomSkillName(e.target.value)}
              />
              <Input
                label="Target Hours"
                type="number"
                min={1}
                max={100000}
                value={targetHours}
                onChange={(e) => setTargetHours(e.target.value)}
              />
              <div className="flex justify-between pt-2">
                <Button variant="secondary" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button onClick={() => setStep(3)}>
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h1 className="text-[18px] font-bold text-[#161B22]">
                  Set your daily practice goal
                </h1>
                <p className="mt-1 text-[13px] text-[#57606A]">
                  Consistent daily practice compounds over time. You can adjust this anytime in
                  Settings.
                </p>
              </div>
              <Input
                label="Daily Goal (Minutes)"
                type="number"
                min={5}
                max={1440}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                {[30, 60, 90, 120, 180].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDailyMinutes(String(m))}
                    className={`rounded-full border px-3 py-1 text-[12px] font-medium cursor-pointer ${
                      Number(dailyMinutes) === m
                        ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                        : 'border-[#E5E8EB] bg-white text-[#57606A]'
                    }`}
                  >
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </button>
                ))}
              </div>

              {errorMsg ? (
                <p className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]" role="alert">
                  {errorMsg}
                </p>
              ) : null}

              <div className="flex justify-between pt-2">
                <Button variant="secondary" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button onClick={finishOnboarding} loading={saving}>
                  Enter Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
