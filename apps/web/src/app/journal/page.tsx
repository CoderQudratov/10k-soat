'use client';

import React, { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Edit3, Plus, Trash2 } from 'lucide-react';
import { formatRelativeDateTime } from '@10k-soat/design-tokens';
import type { JournalEntryResponse } from '@10k-soat/api-client';
import { useApi } from '@/providers/app-providers';
import { AppShell } from '@/components/layout/app-shell';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/ui/states';

export default function PracticeJournalPage() {
  const queryClient = useQueryClient();
  const { client, hydrated, hasToken, submitOffline } = useApi();

  const [filterSkillId, setFilterSkillId] = useState('');
  const [filterTag, setFilterTag] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JournalEntryResponse | null>(null);

  // Form state
  const [userSkillId, setUserSkillId] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [outcomes, setOutcomes] = useState('');
  const [moodRating, setMoodRating] = useState('4');
  const [energyRating, setEnergyRating] = useState('4');
  const [tagsText, setTagsText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const journalQuery = useInfiniteQuery({
    queryKey: ['journals', { filterSkillId, filterTag }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      client.listJournals({
        cursor: pageParam,
        limit: 20,
        userSkillId: filterSkillId || undefined,
        tag: filterTag.trim() || undefined,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.meta?.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
    enabled: hydrated && hasToken,
  });

  const openModal = (entry?: JournalEntryResponse) => {
    setErrorMsg('');
    if (entry) {
      setEditing(entry);
      setUserSkillId(entry.userSkillId ?? '');
      setTitle(entry.title);
      setNotes(entry.notes);
      setOutcomes(entry.outcomes ?? '');
      setMoodRating(String(entry.moodRating ?? 4));
      setEnergyRating(String(entry.energyRating ?? 4));
      setTagsText(entry.tags.join(', '));
    } else {
      setEditing(null);
      setUserSkillId('');
      setTitle('');
      setNotes('');
      setOutcomes('');
      setMoodRating('4');
      setEnergyRating('4');
      setTagsText('');
    }
    setModalOpen(true);
  };

  const saveMutation = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      if (editing) {
        return client.updateJournal(editing.id, {
          userSkillId: userSkillId || null,
          title: title.trim(),
          notes: notes.trim(),
          outcomes: outcomes.trim() || null,
          moodRating: Number(moodRating) || null,
          energyRating: Number(energyRating) || null,
          tags,
        });
      }
      const idempotencyKey = crypto.randomUUID();
      const payload = {
        userSkillId: userSkillId || undefined,
        title: title.trim(),
        notes: notes.trim(),
        outcomes: outcomes.trim() || undefined,
        moodRating: Number(moodRating) || undefined,
        energyRating: Number(energyRating) || undefined,
        tags,
        idempotencyKey,
      };
      return submitOffline(
        {
          clientMutationId: idempotencyKey,
          operation: 'JOURNAL_CREATE',
          clientTimestamp: new Date().toISOString(),
          payload,
        },
        () => client.createJournal(payload),
      );
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['journals'] });
      setModalOpen(false);
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Save failed'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => client.deleteJournal(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['journals'] }),
  });

  const entries = journalQuery.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-[#161B22]">
              Practice Journal
            </h1>
            <p className="mt-1 text-[13px] text-[#57606A]">
              Document learning outcomes, breakthroughs, and reflection notes.
            </p>
          </div>
          <Button onClick={() => openModal()}>
            <Plus className="h-4 w-4" />
            New Entry
          </Button>
        </div>

        <Card>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select value={filterSkillId} onChange={(e) => setFilterSkillId(e.target.value)}>
              <option value="">All Skills</option>
              {(skillsQuery.data?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
            <Input
              placeholder="Filter by tag (e.g. algorithms, scales)..."
              value={filterTag}
              onChange={(e) => setFilterTag(e.target.value)}
            />
          </div>
        </Card>

        {journalQuery.isLoading ? (
          <div className="space-y-3">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : journalQuery.isError ? (
          <ErrorState
            message="Failed to load journal entries."
            onRetry={() => journalQuery.refetch()}
          />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No journal entries yet"
            description="Write down what you learned after deliberate practice to reinforce retention."
            action={
              <Button size="sm" onClick={() => openModal()}>
                <Plus className="h-3.5 w-3.5" />
                Write First Entry
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => (
              <Card key={entry.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {entry.userSkill ? (
                        <Badge tone="green">
                          {entry.userSkill.customName ?? entry.userSkill.skill.name}
                        </Badge>
                      ) : null}
                      {entry.moodRating ? <Badge>Mood {entry.moodRating}/5</Badge> : null}
                      {entry.energyRating ? <Badge>Energy {entry.energyRating}/5</Badge> : null}
                      <span className="text-[12px] text-[#8B949E] tabular-nums">
                        {formatRelativeDateTime(entry.createdAt)}
                      </span>
                    </div>
                    <h2 className="text-[16px] font-semibold text-[#161B22]">{entry.title}</h2>
                  </div>

                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" onClick={() => openModal(entry)}>
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[#DC2626] hover:bg-[#FEF2F2]"
                      onClick={() => deleteMutation.mutate(entry.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <p className="mt-2.5 text-[13px] leading-relaxed text-[#161B22] whitespace-pre-wrap">
                  {entry.notes}
                </p>

                {entry.outcomes ? (
                  <div className="mt-3 rounded-lg border border-[#C8E6CE] bg-[#EAF5ED] px-3 py-2 text-[12px] text-[#2D6A43]">
                    <strong>Key Outcomes:</strong> {entry.outcomes}
                  </div>
                ) : null}

                {entry.tags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {entry.tags.map((t) => (
                      <Badge key={t}>#{t}</Badge>
                    ))}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}

        {journalQuery.hasNextPage ? (
          <div className="flex justify-center">
            <Button
              variant="secondary"
              loading={journalQuery.isFetchingNextPage}
              onClick={() => journalQuery.fetchNextPage()}
            >
              Load More Entries
            </Button>
          </div>
        ) : null}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Journal Entry' : 'New Practice Journal Entry'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <Select
            label="Skill (Optional)"
            value={userSkillId}
            onChange={(e) => setUserSkillId(e.target.value)}
          >
            <option value="">General Reflection</option>
            {(skillsQuery.data?.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </Select>

          <Input
            label="Title"
            placeholder="e.g. Dynamic Programming Breakthrough"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <Textarea
            label="Notes"
            placeholder="What did you practice, struggle with, or master?"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            required
          />

          <Textarea
            label="Learning Outcomes (Optional)"
            value={outcomes}
            onChange={(e) => setOutcomes(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Mood (1-5)"
              value={moodRating}
              onChange={(e) => setMoodRating(e.target.value)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </Select>
            <Select
              label="Energy (1-5)"
              value={energyRating}
              onChange={(e) => setEnergyRating(e.target.value)}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </Select>
          </div>

          <Input
            label="Tags (Comma separated)"
            placeholder="algorithms, deep-work, review"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
          />

          {errorMsg ? <p className="text-[12px] text-[#DC2626]">{errorMsg}</p> : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? 'Save Changes' : 'Publish Entry'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
