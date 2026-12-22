import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  Database,
  History,
  Home,
  Layers,
  Search,
  Settings,
  Timer,
  Trophy,
  Zap,
} from 'lucide-react';
import { useRouter } from '../../lib/router.js';

const COMMANDS = [
  { href: '/focus?preset=two_min', label: 'Start 2-Min Spark (Atomic Habits)', icon: Zap, group: 'Quick Actions' },
  { href: '/focus', label: 'Open Focus Timer', icon: Timer, group: 'Quick Actions' },
  { href: '/planner', label: 'Work Planner & Tasks', icon: CheckSquare, group: 'Pages' },
  { href: '/dashboard', label: 'Dashboard', icon: Home, group: 'Pages' },
  { href: '/skills', label: 'My Skills', icon: Layers, group: 'Pages' },
  { href: '/sessions', label: 'Session History', icon: History, group: 'Pages' },
  { href: '/journal', label: 'Practice Journal', icon: BookOpen, group: 'Pages' },
  { href: '/analytics', label: 'Analytics & Goals', icon: BarChart3, group: 'Pages' },
  { href: '/journey', label: '10,000h Journey', icon: Compass, group: 'Pages' },
  { href: '/achievements', label: 'Achievements', icon: Trophy, group: 'Pages' },
  { href: '/calendar', label: 'Calendar', icon: Calendar, group: 'Pages' },
  { href: '/profile', label: 'Profile & SQLite Sync Inspector', icon: Database, group: 'System' },
  { href: '/settings', label: 'Settings', icon: Settings, group: 'System' },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate } = useRouter();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter((c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/25 backdrop-blur-[2px] pt-[12vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#E5E8EB] bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-[#EEF1F4] px-4 py-3">
          <Search className="h-4 w-4 text-[#8B949E]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a screen or action..."
            className="w-full text-[13px] text-[#161B22] placeholder:text-[#8B949E] focus:outline-none"
          />
        </div>
        <div className="max-h-[360px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-[12px] text-[#8B949E]">No matching commands</p>
          ) : (
            filtered.map((cmd) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.href}
                  type="button"
                  onClick={() => {
                    navigate(cmd.href);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[13px] text-[#161B22] hover:bg-[#EAF5ED] hover:text-[#2D6A43] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-[#57606A]" />
                    <span>{cmd.label}</span>
                  </span>
                  <span className="text-[10px] text-[#8B949E]">{cmd.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
