import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createOfflineQueryFn } from '../../lib/desktop-runtime.js';
import { useDesktopApp } from '../../providers/desktop-providers.js';
import { Button, Input, Modal, Select, Textarea } from '../ui/index.js';

export function CreateSkillModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { client } = useDesktopApp();
  const queryClient = useQueryClient();

  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [customName, setCustomName] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['skills', 'catalog'],
    enabled: open,
    queryFn: createOfflineQueryFn('catalog', 'default', () => client.getSkillCatalog()),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      client.createUserSkill({
        skillId: selectedSkillId,
        customName: customName.trim() || undefined,
        targetHours: Number(targetHours) || 10000,
        description: reason.trim() || undefined,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
      await queryClient.invalidateQueries({ queryKey: ['analytics'] });
      setCustomName('');
      setReason('');
      setError(null);
      onClose();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to create skill');
    },
  });

  const catalog = catalogQuery.data?.data ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Track New Skill"
      subtitle="Set a mastery target (default 10,000 hours — customizable anytime)."
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const skillId = selectedSkillId || catalog[0]?.id || '';
          if (!skillId) {
            setError('Please pick a skill from the catalog (connect online if catalog is empty).');
            return;
          }
          setSelectedSkillId(skillId);
          setError(null);
          createMutation.mutate();
        }}
      >
        <Select
          label="Skill Catalog"
          value={selectedSkillId || catalog[0]?.id || ''}
          onChange={(e) => setSelectedSkillId(e.target.value)}
        >
          {catalog.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.category?.name ?? 'General'})
            </option>
          ))}
        </Select>

        <Input
          label="Custom Display Name (optional)"
          placeholder="e.g. Backend Engineering (NestJS)"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
        />

        <div className="space-y-1.5">
          <Input
            label="Target Hours"
            type="number"
            min={1}
            max={50000}
            value={targetHours}
            onChange={(e) => setTargetHours(e.target.value)}
          />
          <div className="flex gap-1.5">
            {['100', '500', '1000', '2500', '10000'].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setTargetHours(h)}
                className="rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-2.5 py-1 text-[11px] font-medium text-[#57606A] hover:border-[#4F9A66] hover:text-[#2D6A43] cursor-pointer"
              >
                {Number(h).toLocaleString()}h
              </button>
            ))}
          </div>
        </div>

        <Textarea
          label="Why this skill matters (optional)"
          placeholder="Your long-term purpose or milestone..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />

        {error ? <p className="text-[12px] text-[#CF222E]">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={createMutation.isPending}>
            Add Skill
          </Button>
        </div>
      </form>
    </Modal>
  );
}
