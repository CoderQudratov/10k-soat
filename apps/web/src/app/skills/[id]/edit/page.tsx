'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Trash2 } from 'lucide-react';
import type { UserSkillStatus } from '@10k-soat/contracts';
import { SKILL_COLOR_SWATCHES } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { ErrorState, SkeletonCard } from '@/components/ui/states';

export default function EditSkillPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken } = useApi();

  const [customName, setCustomName] = useState('');
  const [description, setDescription] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [status, setStatus] = useState<UserSkillStatus>('ACTIVE');
  const [colorHex, setColorHex] = useState<string>(SKILL_COLOR_SWATCHES[0]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const skillQuery = useQuery({
    queryKey: ['skill', id],
    queryFn: () => client.getUserSkill(id),
    enabled: hydrated && hasToken && Boolean(id),
  });

  useEffect(() => {
    const s = skillQuery.data?.data;
    if (!s) return;
    setCustomName(s.customName ?? s.skill.name);
    setDescription(s.description ?? '');
    setTargetHours(String(s.targetHours));
    setStatus(s.status);
    setColorHex(s.colorHex ?? SKILL_COLOR_SWATCHES[0]);
  }, [skillQuery.data]);

  const updateMutation = useMutation({
    mutationFn: () =>
      client.updateUserSkill(id, {
        customName: customName.trim(),
        description: description.trim() || undefined,
        targetHours: Math.max(1, Math.min(100000, Number(targetHours) || 10000)),
        status,
        colorHex,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['skills'] }),
        queryClient.invalidateQueries({ queryKey: ['skill', id] }),
      ]);
      router.push(`/skills/${id}`);
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => client.deleteUserSkill(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
      router.push('/skills');
    },
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-xl space-y-5">
        <Link
          href={`/skills/${id}`}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#57606A] hover:text-[#161B22]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Skill Details
        </Link>

        {skillQuery.isLoading ? (
          <SkeletonCard />
        ) : skillQuery.isError ? (
          <ErrorState message="Skill not found." onRetry={() => skillQuery.refetch()} />
        ) : (
          <Card>
            <h1 className="text-[18px] font-bold text-[#161B22]">Edit Skill</h1>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setErrorMsg('');
                updateMutation.mutate();
              }}
              className="mt-5 space-y-4"
            >
              <Input
                label="Skill Name"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                required
              />
              <Textarea
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Target Hours"
                  type="number"
                  min={1}
                  max={100000}
                  value={targetHours}
                  onChange={(e) => setTargetHours(e.target.value)}
                />
                <Select
                  label="Status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as UserSkillStatus)}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="PAUSED">Paused</option>
                  <option value="ARCHIVED">Archived</option>
                  <option value="COMPLETED">Completed</option>
                </Select>
              </div>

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

              {errorMsg ? <p className="text-[12px] text-[#DC2626]">{errorMsg}</p> : null}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF1F4] pt-4">
                {!confirmDelete ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-[#DC2626] hover:bg-[#FEF2F2]"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Skill
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      loading={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate()}
                    >
                      Confirm Delete
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                )}

                <div className="flex gap-2">
                  <Link href={`/skills/${id}`}>
                    <Button type="button" variant="secondary">
                      Cancel
                    </Button>
                  </Link>
                  <Button type="submit" loading={updateMutation.isPending}>
                    Save Changes
                  </Button>
                </div>
              </div>
            </form>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
