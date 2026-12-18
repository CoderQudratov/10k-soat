'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { SKILL_COLOR_SWATCHES } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';

export default function NewSkillPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken } = useApi();

  const [skillId, setSkillId] = useState('');
  const [customName, setCustomName] = useState('');
  const [description, setDescription] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [colorHex, setColorHex] = useState<string>(SKILL_COLOR_SWATCHES[0]);
  const [errorMsg, setErrorMsg] = useState('');

  const catalogQuery = useQuery({
    queryKey: ['skill-catalog'],
    queryFn: () => client.getSkillCatalog(),
    enabled: hydrated && hasToken,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      client.createUserSkill({
        ...(skillId ? { skillId } : {}),
        ...(customName.trim() ? { customName: customName.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        targetHours: Math.max(1, Math.min(100000, Number(targetHours) || 10000)),
        colorHex,
      }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
      router.push(`/skills/${res.data.id}`);
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create skill');
    },
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-xl space-y-5">
        <Link
          href="/skills"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#57606A] hover:text-[#161B22]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to My Skills
        </Link>

        <Card>
          <h1 className="text-[18px] font-bold text-[#161B22]">Create New Skill</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Pick from the catalog or enter a custom skill. 10,000h is customizable to any target.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setErrorMsg('');
              if (!skillId && !customName.trim()) {
                setErrorMsg('Choose a catalog skill or enter a custom skill name.');
                return;
              }
              createMutation.mutate();
            }}
            className="mt-5 space-y-4"
          >
            <Select
              label="Catalog Skill (Optional)"
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
            >
              <option value="">-- Custom skill --</option>
              {(catalogQuery.data?.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>

            <Input
              label="Display / Custom Name"
              placeholder="e.g. Backend Development"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />

            <Textarea
              label="Description"
              placeholder="Practice scope and goals..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />

            <Input
              label="Target Hours (1 – 100,000)"
              type="number"
              min={1}
              max={100000}
              value={targetHours}
              onChange={(e) => setTargetHours(e.target.value)}
            />

            <div className="space-y-1.5">
              <span className="text-[12px] font-medium text-[#161B22]">Color Accent</span>
              <div className="flex gap-2">
                {SKILL_COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColorHex(swatch)}
                    className={`h-7 w-7 rounded-full cursor-pointer ${
                      colorHex === swatch ? 'ring-2 ring-[#161B22] ring-offset-2' : ''
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>

            {errorMsg ? (
              <p className="text-[12px] text-[#DC2626]" role="alert">
                {errorMsg}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Link href="/skills">
                <Button type="button" variant="secondary">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" loading={createMutation.isPending}>
                Create Skill
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}
