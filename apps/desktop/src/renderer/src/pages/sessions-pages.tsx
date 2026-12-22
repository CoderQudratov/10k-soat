import React, { useState } from 'react';
import { formatDuration } from '@10k-soat/design-tokens';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Plus } from 'lucide-react';
import { createOfflineQueryFn } from '../lib/desktop-runtime.js';
import { Link, useRouter } from '../lib/router.js';
import { useDesktopApp } from '../providers/desktop-providers.js';
import { Badge, Button, Card, EmptyState, LoadingState } from '../components/ui/index.js';
import { AddSessionModal } from '../components/features/add-session-modal.js';

export function SessionsPage() {
  const { client, hasToken } = useDesktopApp();
  const [addOpen, setAddOpen] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: ['sessions', 'list'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('sessions', 'list', () => client.listSessions({ limit: 50 })),
  });

  const sessions = sessionsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[24px] font-bold tracking-tight text-[#161B22]">Session History</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Issue-like log of every focused practice block and manual session.
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Manual Session
        </Button>
      </div>

      <Card padding="none">
        {sessionsQuery.isLoading && sessions.length === 0 ? (
          <LoadingState label="Loading session history..." />
        ) : sessions.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No sessions recorded yet"
              description="Start a focus timer or add a manual session."
            />
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F4]">
            {sessions.map((s, idx) => (
              <Link
                key={s.id}
                href={`/sessions/${s.id}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#F7F8FA] transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                        s.status === 'COMPLETED'
                          ? 'bg-[#4F9A66]'
                          : s.status === 'ACTIVE'
                            ? 'bg-[#2563EB]'
                            : 'bg-[#8B949E]'
                      }`}
                    />
                    <span className="text-[12px] font-medium text-[#8B949E] tabular-nums">
                      #{sessions.length - idx}
                    </span>
                    <span className="truncate text-[13px] font-semibold text-[#161B22]">
                      {s.userSkill?.customName ?? s.userSkill?.skill.name ?? 'Practice'}
                    </span>
                    <Badge variant="neutral">{s.mode}</Badge>
                    <Badge variant={s.status === 'COMPLETED' ? 'green' : 'amber'}>{s.status}</Badge>
                  </div>
                  {s.notes ? (
                    <p className="mt-1 truncate pl-5 text-[12px] text-[#57606A]">{s.notes}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[13px] font-bold text-[#2D6A43] tabular-nums">
                    {formatDuration(s.focusedSeconds)}
                  </span>
                  <span className="text-[11px] text-[#8B949E] tabular-nums">
                    {new Date(s.startedAt).toLocaleString()}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <AddSessionModal open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}

export function SessionDetailPage({ id }: { id: string }) {
  const { client } = useDesktopApp();
  const { navigate } = useRouter();

  const detailQuery = useQuery({
    queryKey: ['sessions', id],
    queryFn: createOfflineQueryFn('session', id, () => client.getSession(id)),
  });

  const session = detailQuery.data?.data;
  if (detailQuery.isLoading && !session) return <LoadingState label="Loading session..." />;
  if (!session) {
    return (
      <EmptyState
        title="Session not found"
        action={<Button onClick={() => navigate('/sessions')}>Back to Sessions</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => navigate('/sessions')}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Sessions
        </Button>
        <div>
          <h1 className="text-[22px] font-bold text-[#161B22]">
            {session.userSkill?.customName ?? session.userSkill?.skill.name ?? 'Focus Session'}
          </h1>
          <p className="text-[12px] text-[#57606A]">
            {new Date(session.startedAt).toLocaleString()} · {session.mode} · {session.source}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-[12px] text-[#57606A]">Focused Time</p>
          <p className="mt-1 text-[24px] font-bold text-[#2D6A43] tabular-nums">
            {formatDuration(session.focusedSeconds)}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#57606A]">Paused Time</p>
          <p className="mt-1 text-[24px] font-bold text-[#161B22] tabular-nums">
            {formatDuration(session.pausedSeconds)}
          </p>
        </Card>
        <Card>
          <p className="text-[12px] text-[#57606A]">Break Time</p>
          <p className="mt-1 text-[24px] font-bold text-[#161B22] tabular-nums">
            {formatDuration(session.breakSeconds)}
          </p>
        </Card>
      </div>

      {session.notes ? (
        <Card>
          <h3 className="text-[14px] font-semibold text-[#161B22]">Session Notes</h3>
          <p className="mt-2 whitespace-pre-wrap text-[13px] text-[#57606A]">{session.notes}</p>
        </Card>
      ) : null}

      <Card>
        <h3 className="text-[14px] font-semibold text-[#161B22]">Recorded Events</h3>
        {session.events.length === 0 ? (
          <p className="mt-2 text-[12px] text-[#8B949E]">Manual entry — no timer events.</p>
        ) : (
          <div className="mt-3 divide-y divide-[#EEF1F4]">
            {session.events.map((ev) => (
              <div key={ev.id} className="flex items-center justify-between py-2 text-[12px]">
                <Badge variant="neutral">{ev.eventType}</Badge>
                <span className="text-[#57606A] tabular-nums">
                  {new Date(ev.occurredAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
