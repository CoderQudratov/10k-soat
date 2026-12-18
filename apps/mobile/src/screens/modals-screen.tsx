import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';
import { colors, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Input } from '@/components/input';
import { Button } from '@/components/button';

export function CreateSkillSheet() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { skillId } = useLocalSearchParams<{ skillId?: string }>();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetHours, setTargetHours] = useState('10000');
  const [errorMsg, setErrorMsg] = useState('');

  const existingQuery = useQuery({
    queryKey: ['skill', skillId],
    queryFn: () => mobileApiClient.getUserSkill(skillId!),
    enabled: Boolean(skillId),
  });

  useEffect(() => {
    const s = existingQuery.data?.data;
    if (!s) return;
    setName(s.customName ?? s.skill.name);
    setDescription(s.description ?? '');
    setTargetHours(String(s.targetHours));
  }, [existingQuery.data]);

  const mutation = useMutation({
    mutationFn: () => {
      const target = Math.max(1, Math.min(100000, Number(targetHours) || 10000));
      if (skillId) {
        return mobileApiClient.updateUserSkill(skillId, {
          customName: name.trim(),
          description: description.trim() || undefined,
          targetHours: target,
        });
      }
      return mobileApiClient.createUserSkill({
        customName: name.trim(),
        description: description.trim() || undefined,
        targetHours: target,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['skills'] });
      if (skillId) await queryClient.invalidateQueries({ queryKey: ['skill', skillId] });
      router.back();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md }}
    >
      <ThemedText variant="title">{skillId ? 'Edit Skill' : 'New Skill'}</ThemedText>
      <Input label="Skill Name" value={name} onChangeText={setName} placeholder="e.g. TypeScript" />
      <Input
        label="Target Hours"
        value={targetHours}
        onChangeText={setTargetHours}
        keyboardType="numeric"
      />
      <Input label="Description (Optional)" value={description} onChangeText={setDescription} multiline />
      {errorMsg ? (
        <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
          {errorMsg}
        </ThemedText>
      ) : null}
      <Button
        title={skillId ? 'Save Changes' : 'Create Skill'}
        loading={mutation.isPending}
        onPress={() => {
          if (!name.trim()) {
            setErrorMsg('Skill name is required.');
            return;
          }
          mutation.mutate();
        }}
      />
    </ScrollView>
  );
}

export function AddSessionSheet() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [durationMinutes, setDurationMinutes] = useState('45');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
  });

  const firstSkillId = skillsQuery.data?.data?.[0]?.id ?? '';

  const mutation = useMutation({
    mutationFn: () => {
      const mins = Math.max(1, Number(durationMinutes) || 30);
      const end = new Date();
      const start = new Date(end.getTime() - mins * 60 * 1000);
      return mobileApiClient.createManualSession({
        userSkillId: firstSkillId,
        mode: 'CUSTOM',
        startedAt: start.toISOString(),
        endedAt: end.toISOString(),
        breakSeconds: 0,
        pausedSeconds: 0,
        idempotencyKey: `mob-manual-${Date.now()}`,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['skills'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
      ]);
      router.back();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md }}
    >
      <ThemedText variant="title">Log Practice Session</ThemedText>
      <ThemedText variant="subhead">
        Skill: {skillsQuery.data?.data?.[0]?.displayName ?? 'Create a skill first'}
      </ThemedText>
      <Input
        label="Focused Duration (Minutes)"
        value={durationMinutes}
        onChangeText={setDurationMinutes}
        keyboardType="numeric"
      />
      <Input label="Notes" value={notes} onChangeText={setNotes} placeholder="What did you practice?" multiline />
      {errorMsg ? (
        <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
          {errorMsg}
        </ThemedText>
      ) : null}
      <Button
        title="Save Session"
        disabled={!firstSkillId}
        loading={mutation.isPending}
        onPress={() => mutation.mutate()}
      />
    </ScrollView>
  );
}

export function CreateJournalSheet() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ focusSessionId?: string; userSkillId?: string }>();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      mobileApiClient.createJournal({
        userSkillId: params.userSkillId,
        focusSessionId: params.focusSessionId,
        title: title.trim(),
        notes: notes.trim(),
        outcomes: outcomes.trim() || undefined,
        tags: [],
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['journals'] });
      router.back();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.base, gap: spacing.md }}
    >
      <ThemedText variant="title">New Journal Note</ThemedText>
      <Input label="Title" value={title} onChangeText={setTitle} placeholder="Key breakthrough..." />
      <Input label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="What did you learn?" />
      <Input label="Outcomes (Optional)" value={outcomes} onChangeText={setOutcomes} multiline />
      {errorMsg ? (
        <View>
          <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
            {errorMsg}
          </ThemedText>
        </View>
      ) : null}
      <Button
        title="Save Entry"
        loading={mutation.isPending}
        onPress={() => {
          if (!title.trim() || !notes.trim()) {
            setErrorMsg('Title and notes are required.');
            return;
          }
          mutation.mutate();
        }}
      />
    </ScrollView>
  );
}
