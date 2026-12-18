'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from '@/providers/app-providers';

export default function SkillsPage() {
  const { client } = useApi();
  const queryClient = useQueryClient();
  const [customName, setCustomName] = useState('');
  const [targetHours, setTargetHours] = useState('10000');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      client.createUserSkill({
        customName,
        targetHours: Number(targetHours) || 10000,
      }),
    onSuccess: () => {
      setCustomName('');
      queryClient.invalidateQueries({ queryKey: ['skills'] });
    },
  });

  return (
    <section>
      <h1>Skills & Custom Mastery Targets</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (customName.trim()) createMutation.mutate();
        }}
        style={{ display: 'flex', gap: 8, marginBottom: 16 }}
      >
        <input
          placeholder="Skill name"
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
        />
        <input
          type="number"
          min={1}
          max={100000}
          placeholder="Target hours"
          value={targetHours}
          onChange={(e) => setTargetHours(e.target.value)}
        />
        <button type="submit" disabled={createMutation.isPending}>
          Add Skill
        </button>
      </form>

      {skillsQuery.isLoading && <p>Loading skills...</p>}
      {skillsQuery.isError && <p>Failed to load skills (ensure you are logged in).</p>}
      {skillsQuery.data ? <pre>{JSON.stringify(skillsQuery.data.data, null, 2)}</pre> : null}
    </section>
  );
}
