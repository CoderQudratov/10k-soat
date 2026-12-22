'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, Layers, Clock, ArrowRight } from 'lucide-react';
import { formatDuration } from '@10k-soat/design-tokens';
import { useApi } from '@/providers/app-providers';
import { Modal } from '@/components/ui/modal';

const QUICK_ROUTES = [
  { label: 'Dashboard', href: '/dashboard' },
  { label: 'Work Planner & Tasks', href: '/planner' },
  { label: 'My Skills', href: '/skills' },
  { label: 'Focus Timer', href: '/focus' },
  { label: 'Session History', href: '/sessions' },
  { label: 'Practice Journal', href: '/journal' },
  { label: 'Analytics', href: '/analytics' },
  { label: '10K Journey', href: '/journey' },
  { label: 'Achievements', href: '/achievements' },
  { label: 'Calendar', href: '/calendar' },
  { label: 'Notifications', href: '/notifications' },
  { label: 'Profile & Sync', href: '/profile' },
  { label: 'Settings', href: '/settings' },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { client, hasToken } = useApi();
  const [query, setQuery] = useState('');

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: open && hasToken,
  });

  const sessionsQuery = useQuery({
    queryKey: ['recent-sessions-cmd'],
    queryFn: () => client.listSessions({ limit: 8 }),
    enabled: open && hasToken,
  });

  const q = query.trim().toLowerCase();

  const filteredRoutes = useMemo(
    () => QUICK_ROUTES.filter((r) => !q || r.label.toLowerCase().includes(q)),
    [q],
  );

  const filteredSkills = useMemo(() => {
    const list = skillsQuery.data?.data ?? [];
    return list.filter((s) => !q || s.displayName.toLowerCase().includes(q)).slice(0, 5);
  }, [skillsQuery.data, q]);

  const filteredSessions = useMemo(() => {
    const list = sessionsQuery.data?.data ?? [];
    return list
      .filter((s) => {
        if (!q) return true;
        const skillName = s.userSkill?.customName ?? s.userSkill?.skill.name ?? '';
        return (
          skillName.toLowerCase().includes(q) || (s.notes ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [sessionsQuery.data, q]);

  const navigate = (href: string) => {
    onClose();
    setQuery('');
    router.push(href);
  };

  return (
    <Modal open={open} onClose={onClose} title="Quick Search" subtitle="Jump to skills, sessions, or screens">
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#8B949E]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search skills, sessions, or pages..."
            className="h-9 w-full rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] pl-9 pr-3 text-[13px] text-[#161B22] placeholder:text-[#8B949E] focus:border-[#4F9A66] focus:bg-white focus:outline-none"
          />
        </div>

        {filteredSkills.length > 0 ? (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8B949E]">
              Skills
            </p>
            <div className="divide-y divide-[#EEF1F4] rounded-lg border border-[#E5E8EB]">
              {filteredSkills.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => navigate(`/skills/${s.id}`)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-[#F7F8FA] cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium text-[#161B22]">
                    <Layers className="h-3.5 w-3.5 text-[#4F9A66]" />
                    {s.displayName}
                  </span>
                  <span className="text-[12px] text-[#57606A] tabular-nums">
                    {formatDuration(s.totalFocusedSeconds)} / {s.targetHours.toLocaleString()}h
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {filteredSessions.length > 0 ? (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8B949E]">
              Recent Sessions
            </p>
            <div className="divide-y divide-[#EEF1F4] rounded-lg border border-[#E5E8EB]">
              {filteredSessions.map((sess) => (
                <button
                  key={sess.id}
                  type="button"
                  onClick={() => navigate(`/sessions/${sess.id}`)}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-[#F7F8FA] cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate text-[#161B22]">
                    <Clock className="h-3.5 w-3.5 text-[#57606A] shrink-0" />
                    <span className="truncate">
                      {sess.userSkill?.customName ?? sess.userSkill?.skill.name ?? 'Session'}
                      {sess.notes ? `: ${sess.notes}` : ''}
                    </span>
                  </span>
                  <span className="ml-2 shrink-0 text-[12px] text-[#57606A] tabular-nums">
                    {formatDuration(sess.focusedSeconds)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8B949E]">
            Navigation
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {filteredRoutes.map((r) => (
              <button
                key={r.href}
                type="button"
                onClick={() => navigate(r.href)}
                className="flex items-center justify-between rounded-lg border border-[#EEF1F4] px-3 py-2 text-[13px] text-[#161B22] hover:bg-[#F7F8FA] cursor-pointer"
              >
                <span>{r.label}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#8B949E]" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
