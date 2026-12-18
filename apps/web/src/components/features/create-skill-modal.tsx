'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SKILL_COLOR_SWATCHES } from '@10k-soat/design-tokens';
import type { UserSkillResponse } from '@10k-soat/api-client';
import { useApi } from '@/providers/app-providers';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';

const TARGET_PRESETS = [100, 500, 1000, 2500, 10000];

export function CreateEditSkillModal({
  open,
  onClose,
  existingSkill,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  existingSkill?: UserSkillResponse | null;
  onSuccess?: (skill: UserSkillResponse) => void;
}) {
  const { client } = useApi();
  const queryClient = useQueryClient();
  const isEdit = Boolean(existingSkill);

  const [mode, setMode] = useState<'catalog' | 'custom'>('custom');
  const [skillId, setSkillId] = useState('');
  const [customName, setCustomName] = useState('');
  const [description, setDescription] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [colorHex, setColorHex] = useState<string>(SKILL_COLOR_SWATCHES[0]);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    if (existingSkill) {
      setMode('custom');
      setCustomName(existingSkill.customName ?? existingSkill.skill.name);
      setDescription(existingSkill.description ?? '');
      setTargetHours(String(existingSkill.targetHours));
      setColorHex(existingSkill.colorHex ?? SKILL_COLOR_SWATCHES[0]);
    } else {
      setMode('catalog');
      setSkillId('');
      setCustomName('');
      setDescription('');
      setTargetHours('10000');
      setColorHex(SKILL_COLOR_SWATCHES[0]);
    }
  }, [open, existingSkill]);

  const catalogQuery = useQuery({
    queryKey: ['skill-catalog'],
    queryFn: () => client.getSkillCatalog(),
    enabled: open && !isEdit,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedTarget = Math.max(1, Math.min(100000, Number(targetHours) || 10000));
      if (existingSkill) {
        const res = await client.updateUserSkill(existingSkill.id, {
          customName: customName.trim(),
          description: description.trim() || undefined,
          targetHours: parsedTarget,
          colorHex,
        });
        return res.data;
      }
      const res = await client.createUserSkill({
        ...(mode === 'catalog' && skillId ? { skillId } : {}),
        ...(customName.trim() ? { customName: customName.trim() } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
        targetHours: parsedTarget,
        colorHex,
      });
      return res.data;
    },
    onSuccess: async (saved) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['skills'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
      ]);
      onSuccess?.(saved);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save skill');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!isEdit && mode === 'catalog' && !skillId && !customName.trim()) {
      setErrorMsg('Please select a skill from the catalog or switch to custom.');
      return;
    }
    if ((isEdit || mode === 'custom') && !customName.trim()) {
      setErrorMsg('Skill name is required.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Skill' : 'New Skill'}
      subtitle="10,000 hours is a customizable tracking target — choose any benchmark that fits your craft."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isEdit ? (
          <div className="flex rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] p-1">
            <button
              type="button"
              onClick={() => setMode('catalog')}
              className={`flex-1 rounded-md py-1.5 text-[12px] font-medium cursor-pointer transition-colors ${
                mode === 'catalog' ? 'bg-white text-[#161B22] shadow-xs' : 'text-[#57606A]'
              }`}
            >
              From Catalog
            </button>
            <button
              type="button"
              onClick={() => setMode('custom')}
              className={`flex-1 rounded-md py-1.5 text-[12px] font-medium cursor-pointer transition-colors ${
                mode === 'custom' ? 'bg-white text-[#161B22] shadow-xs' : 'text-[#57606A]'
              }`}
            >
              Custom Skill
            </button>
          </div>
        ) : null}

        {!isEdit && mode === 'catalog' ? (
          <Select
            label="Catalog Skill"
            value={skillId}
            onChange={(e) => setSkillId(e.target.value)}
          >
            <option value="">Choose a skill...</option>
            {(catalogQuery.data?.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} {item.category ? `(${item.category.name})` : ''}
              </option>
            ))}
          </Select>
        ) : null}

        <Input
          label={mode === 'catalog' && !isEdit ? 'Custom Label (Optional)' : 'Skill Name'}
          placeholder="e.g. Backend Development, Piano, Japanese"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
        />

        <Textarea
          label="Practice Focus / Scope (Optional)"
          placeholder="What does deliberate practice for this skill look like?"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <div className="space-y-2">
          <Input
            label="Mastery Target (Hours)"
            type="number"
            min={1}
            max={100000}
            value={targetHours}
            onChange={(e) => setTargetHours(e.target.value)}
          />
          <div className="flex flex-wrap gap-1.5">
            {TARGET_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setTargetHours(String(preset))}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums cursor-pointer ${
                  Number(targetHours) === preset
                    ? 'border-[#4F9A66] bg-[#EAF5ED] text-[#2D6A43]'
                    : 'border-[#E5E8EB] bg-white text-[#57606A] hover:bg-[#F3F5F7]'
                }`}
              >
                {preset.toLocaleString()}h
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[12px] font-medium text-[#161B22]">Accent Swatch</span>
          <div className="flex items-center gap-2">
            {SKILL_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setColorHex(swatch)}
                aria-label={`Select color ${swatch}`}
                className={`h-7 w-7 rounded-full cursor-pointer transition-transform ${
                  colorHex === swatch ? 'ring-2 ring-[#161B22] ring-offset-2 scale-105' : ''
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>

        {errorMsg ? (
          <p className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]" role="alert">
            {errorMsg}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saveMutation.isPending}>
            {isEdit ? 'Save Changes' : 'Create Skill'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
