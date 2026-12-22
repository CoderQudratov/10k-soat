import React, { useState } from 'react';
import { isNetworkError } from '@10k-soat/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { createOfflineQueryFn, generateUuid } from '../lib/desktop-runtime.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '../components/ui/index.js';

export function JournalPage() {
  const { client, queue, hasToken, refreshPendingCount, refreshDbStats } = useDesktopApp();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [userSkillId, setUserSkillId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const journalsQuery = useQuery({
    queryKey: ['journals', 'list'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('journals', 'list', () => client.listJournals({ limit: 40 })),
  });

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const dto = {
        title: title.trim(),
        notes: notes.trim(),
        outcomes: outcomes.trim() || undefined,
        userSkillId: userSkillId || undefined,
        tags: [] as string[],
      };
      const mutationId = generateUuid();
      const enqueueOffline = async () => {
        await queue.enqueue({
          clientMutationId: mutationId,
          operation: 'JOURNAL_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload: dto,
        });
        await refreshPendingCount();
        await refreshDbStats();
        return { queued: true };
      };
      if (!navigator.onLine) return enqueueOffline();
      try {
        await client.createJournal(dto);
        return { queued: false };
      } catch (err) {
        if (isNetworkError(err)) return enqueueOffline();
        throw err;
      }
    },
    onSuccess: async (res) => {
      setTitle('');
      setNotes('');
      setOutcomes('');
      if (res.queued) {
        setFeedback('Saved offline in SQLite sync queue. It will upload when online.');
      } else {
        setFeedback('Journal entry saved.');
        await queryClient.invalidateQueries({ queryKey: ['journals'] });
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => client.deleteJournal(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['journals'] }),
  });

  const journals = journalsQuery.data?.data ?? [];
  const skills = skillsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Practice Journal</h1>
        <p className="mt-1 text-[13px] text-[#57606A]">
          Capture key learnings, breakthroughs, and next steps — works offline via SQLite queue.
        </p>
      </div>

      <Card>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() || !notes.trim()) return;
            createMutation.mutate();
          }}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="md:col-span-2">
              <Input
                label="Title"
                required
                placeholder="e.g. Finally clicked PostgreSQL index scans"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <Select label="Skill (optional)" value={userSkillId} onChange={(e) => setUserSkillId(e.target.value)}>
              <option value="">General</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
          </div>
          <Textarea
            label="Reflection Notes"
            required
            placeholder="What did you practice, where did you struggle, and what improved?"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Input
            label="Concrete Outcomes (optional)"
            placeholder="e.g. Reduced query latency from 420ms to 18ms"
            value={outcomes}
            onChange={(e) => setOutcomes(e.target.value)}
          />
          <div className="flex items-center justify-between pt-1">
            <span className="text-[12px] text-[#2D6A43]">{feedback ?? ''}</span>
            <Button type="submit" loading={createMutation.isPending}>
              <Plus className="h-4 w-4" />
              Save Entry
            </Button>
          </div>
        </form>
      </Card>

      {journalsQuery.isLoading && journals.length === 0 ? (
        <LoadingState label="Loading journal entries..." />
      ) : journals.length === 0 ? (
        <EmptyState
          title="Your journal is empty"
          description="Write a brief note after practice sessions to compound learning."
          icon={<BookOpen className="h-5 w-5" />}
        />
      ) : (
        <div className="space-y-3">
          {journals.map((entry) => (
            <Card key={entry.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[15px] font-semibold text-[#161B22]">{entry.title}</h3>
                    {entry.userSkill ? (
                      <Badge variant="green">
                        {entry.userSkill.customName ?? entry.userSkill.skill.name}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#8B949E]">
                    {new Date(entry.createdAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(entry.id)}
                  aria-label="Delete journal"
                  className="rounded-lg p-1.5 text-[#8B949E] hover:bg-[#FFEBE9] hover:text-[#CF222E] cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-[13px] text-[#161B22] leading-relaxed">
                {entry.notes}
              </p>
              {entry.outcomes ? (
                <div className="mt-3 rounded-xl bg-[#EAF5ED] px-3 py-2 text-[12px] text-[#2D6A43]">
                  <strong>Outcome:</strong> {entry.outcomes}
                </div>
              ) : null}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
