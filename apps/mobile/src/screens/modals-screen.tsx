import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  GENERAL_FOCUS_SKILL_ID,
  GENERAL_FOCUS_SKILL_NAME,
  ensureGeneralFocusSkillId,
} from '@10k-soat/api-client';
import type { FocusMode } from '@10k-soat/contracts';
import { mobileApiClient } from '@/lib/api';
import { useMobileAuth } from '@/lib/auth-context';
import { colors, radius, spacing } from '@/theme';
import { ThemedText } from '@/components/themed-text';
import { Input } from '@/components/input';
import { Button } from '@/components/button';

const SESSION_MODES: Array<{ value: FocusMode; label: string }> = [
  { value: 'DEEP_WORK', label: 'Deep Work' },
  { value: 'POMODORO', label: 'Pomodoro' },
  { value: 'FLOWTIME', label: 'Flowtime' },
  { value: 'STOPWATCH', label: 'Stopwatch' },
  { value: 'CUSTOM', label: 'Custom' },
];

function makeClientKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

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
  const params = useLocalSearchParams<{ userSkillId?: string }>();
  const { isOnline, submitOffline } = useMobileAuth();

  const [selectedSkillId, setSelectedSkillId] = useState(
    params.userSkillId || GENERAL_FOCUS_SKILL_ID,
  );
  const [mode, setMode] = useState<FocusMode>('DEEP_WORK');
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
  });

  const skills = (skillsQuery.data?.data ?? []).filter((s) => s.status === 'ACTIVE');

  const mutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const mins = Math.max(1, Number(durationMinutes) || 30);
      const end = new Date();
      const start = new Date(end.getTime() - mins * 60 * 1000);
      const idempotencyKey = makeClientKey('mob-manual');
      const targetSkillId = selectedSkillId || GENERAL_FOCUS_SKILL_ID;
      const basePayload = {
        userSkillId: targetSkillId,
        mode,
        startedAt: start.toISOString(),
        endedAt: end.toISOString(),
        breakSeconds: 0,
        pausedSeconds: 0,
        idempotencyKey,
        notes: notes.trim() || undefined,
      };
      return submitOffline(
        {
          clientMutationId: idempotencyKey,
          operation: 'MANUAL_SESSION_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload: basePayload,
        },
        async () => {
          const resolvedId =
            targetSkillId === GENERAL_FOCUS_SKILL_ID
              ? await ensureGeneralFocusSkillId(mobileApiClient)
              : targetSkillId;
          return mobileApiClient.createManualSession({
            ...basePayload,
            userSkillId: resolvedId,
          });
        },
      );
    },
    onSuccess: async (res) => {
      if (res.status === 'queued') {
        router.back();
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['skills'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
        queryClient.invalidateQueries({ queryKey: ['analytics-overview'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar-heatmap'] }),
        queryClient.invalidateQueries({ queryKey: ['goals'] }),
        queryClient.invalidateQueries({ queryKey: ['streaks'] }),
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

      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="caption" style={{ color: colors.textPrimary, fontWeight: '600' }}>
          Skill
        </ThemedText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            <Pressable
              onPress={() => setSelectedSkillId(GENERAL_FOCUS_SKILL_ID)}
              style={{
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs + 2,
                borderRadius: radius.full,
                borderWidth: 1,
                borderColor:
                  selectedSkillId === GENERAL_FOCUS_SKILL_ID
                    ? colors.green500
                    : colors.borderDefault,
                backgroundColor:
                  selectedSkillId === GENERAL_FOCUS_SKILL_ID
                    ? colors.green50
                    : colors.bgSurface,
              }}
            >
              <ThemedText
                variant="caption"
                style={{
                  color:
                    selectedSkillId === GENERAL_FOCUS_SKILL_ID
                      ? colors.green700
                      : colors.textSecondary,
                  fontWeight: '600',
                }}
              >
                {GENERAL_FOCUS_SKILL_NAME}
              </ThemedText>
            </Pressable>
            {skills.map((s) => {
              const active = selectedSkillId === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setSelectedSkillId(s.id)}
                  style={{
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs + 2,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: active ? colors.green500 : colors.borderDefault,
                    backgroundColor: active ? colors.green50 : colors.bgSurface,
                  }}
                >
                  <ThemedText
                    variant="caption"
                    style={{ color: active ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                  >
                    {s.displayName}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      <View style={{ gap: spacing.xs }}>
        <ThemedText variant="caption" style={{ color: colors.textPrimary, fontWeight: '600' }}>
          Focus Method
        </ThemedText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', gap: spacing.xs }}>
            {SESSION_MODES.map((m) => {
              const active = mode === m.value;
              return (
                <Pressable
                  key={m.value}
                  onPress={() => setMode(m.value)}
                  style={{
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.xs + 2,
                    borderRadius: radius.full,
                    borderWidth: 1,
                    borderColor: active ? colors.green500 : colors.borderDefault,
                    backgroundColor: active ? colors.green50 : colors.bgSurface,
                  }}
                >
                  <ThemedText
                    variant="caption"
                    style={{ color: active ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                  >
                    {m.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      <Input
        label="Focused Duration (Minutes)"
        value={durationMinutes}
        onChangeText={setDurationMinutes}
        keyboardType="numeric"
      />
      <Input label="Notes" value={notes} onChangeText={setNotes} placeholder="What did you practice?" multiline />
      {!isOnline ? (
        <View
          style={{
            borderRadius: radius.md,
            backgroundColor: '#FFF8E6',
            borderWidth: 1,
            borderColor: '#F5DFA6',
            padding: spacing.sm,
          }}
        >
          <ThemedText variant="caption" style={{ color: '#8A5A00' }}>
            You are offline. This session will be saved locally and synced automatically when you
            reconnect.
          </ThemedText>
        </View>
      ) : null}
      {errorMsg ? (
        <ThemedText variant="caption" selectable style={{ color: colors.danger600 }}>
          {errorMsg}
        </ThemedText>
      ) : null}
      <Button
        title="Save Session"
        disabled={!selectedSkillId}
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
  const { isOnline, submitOffline } = useMobileAuth();

  const [selectedSkillId, setSelectedSkillId] = useState(
    params.userSkillId &&
      params.userSkillId !== GENERAL_FOCUS_SKILL_ID &&
      !params.userSkillId.startsWith('local-')
      ? params.userSkillId
      : '',
  );
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => mobileApiClient.listUserSkills(),
  });
  const skills = skillsQuery.data?.data ?? [];

  const mutation = useMutation({
    networkMode: 'always',
    mutationFn: () => {
      const idempotencyKey = makeClientKey('mob-journal');
      const safeSkillId =
        selectedSkillId &&
        selectedSkillId !== GENERAL_FOCUS_SKILL_ID &&
        !selectedSkillId.startsWith('local-')
          ? selectedSkillId
          : undefined;
      const payload = {
        userSkillId: safeSkillId,
        focusSessionId: params.focusSessionId,
        title: title.trim(),
        notes: notes.trim(),
        outcomes: outcomes.trim() || undefined,
        tags: [],
        idempotencyKey,
      };
      return submitOffline(
        {
          clientMutationId: idempotencyKey,
          operation: 'JOURNAL_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => mobileApiClient.createJournal(payload),
      );
    },
    onSuccess: async (res) => {
      if (res.status !== 'queued') {
        await queryClient.invalidateQueries({ queryKey: ['journals'] });
      }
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

      {skills.length > 0 ? (
        <View style={{ gap: spacing.xs }}>
          <ThemedText variant="caption" style={{ color: colors.textPrimary, fontWeight: '600' }}>
            Skill (Optional)
          </ThemedText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              <Pressable
                onPress={() => setSelectedSkillId('')}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs + 2,
                  borderRadius: radius.full,
                  borderWidth: 1,
                  borderColor: !selectedSkillId ? colors.green500 : colors.borderDefault,
                  backgroundColor: !selectedSkillId ? colors.green50 : colors.bgSurface,
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{ color: !selectedSkillId ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                >
                  None
                </ThemedText>
              </Pressable>
              {skills.map((s) => {
                const active = selectedSkillId === s.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => setSelectedSkillId(s.id)}
                    style={{
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs + 2,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: active ? colors.green500 : colors.borderDefault,
                      backgroundColor: active ? colors.green50 : colors.bgSurface,
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{ color: active ? colors.green700 : colors.textSecondary, fontWeight: '600' }}
                    >
                      {s.displayName}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      ) : null}

      <Input label="Title" value={title} onChangeText={setTitle} placeholder="Key breakthrough..." />
      <Input label="Notes" value={notes} onChangeText={setNotes} multiline placeholder="What did you learn?" />
      <Input label="Outcomes (Optional)" value={outcomes} onChangeText={setOutcomes} multiline />
      {!isOnline ? (
        <View
          style={{
            borderRadius: radius.md,
            backgroundColor: '#FFF8E6',
            borderWidth: 1,
            borderColor: '#F5DFA6',
            padding: spacing.sm,
          }}
        >
          <ThemedText variant="caption" style={{ color: '#8A5A00' }}>
            You are offline. This journal note will be saved locally and synced automatically when
            you reconnect.
          </ThemedText>
        </View>
      ) : null}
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
