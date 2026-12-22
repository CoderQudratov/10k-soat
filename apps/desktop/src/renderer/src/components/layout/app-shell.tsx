import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  Database,
  History,
  Home,
  Layers,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Timer,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { createOfflineQueryFn, cn } from '../../lib/desktop-runtime.js';
import { Link, useRouter } from '../../lib/router.js';
import { useDesktopApp } from '../../providers/desktop-providers.js';
import { TenKSoatLogo } from '../ui/index.js';
import { CommandPalette } from '../features/command-palette.js';

const PRIMARY_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: Home },
  { href: '/planner', label: 'Planner', icon: CheckSquare },
  { href: '/skills', label: 'My Skills', icon: Layers },
  { href: '/focus', label: 'Focus Timer', icon: Timer },
  { href: '/sessions', label: 'Sessions', icon: History },
  { href: '/journal', label: 'Journal', icon: BookOpen },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/journey', label: 'Journey (10K)', icon: Compass },
  { href: '/achievements', label: 'Achievements', icon: Trophy },
];

const SECONDARY_NAV = [
  { href: '/calendar', label: 'Calendar', icon: Calendar },
  { href: '/profile', label: 'Profile & Sync', icon: Database },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname, navigate } = useRouter();
  const {
    client,
    hasToken,
    isOnline,
    isSyncing,
    pendingCount,
    timerSession,
    platformLabel,
    syncNow,
    signOut,
  } = useDesktopApp();
  const [paletteOpen, setPaletteOpen] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('me', 'default', () => client.getMe()),
  });

  const skillsQuery = useQuery({
    queryKey: ['skills', 'active'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('skills', 'active', () => client.listUserSkills()),
  });

  const notifQuery = useQuery({
    queryKey: ['notifications', 'unread'],
    enabled: hasToken,
    queryFn: createOfflineQueryFn('notifications', 'unread', () =>
      client.listNotifications({ limit: 5 }),
    ),
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const user = meQuery.data?.data;
  const initials = (user?.profile?.displayName || user?.email || 'D')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  const skillsCount = skillsQuery.data?.data.length ?? 0;
  const unreadCount = notifQuery.data?.data.unreadCount ?? 0;

  return (
    <div className="flex h-screen overflow-hidden bg-[#F7F8FA] text-[#161B22]">
      {/* Left Sidebar */}
      <aside className="flex w-[240px] shrink-0 flex-col border-r border-[#E5E8EB] bg-white">
        <div className="flex h-14 items-center justify-between px-4 border-b border-[#EEF1F4]">
          <Link href="/dashboard">
            <TenKSoatLogo />
          </Link>
          <span className="rounded-md bg-[#F3F5F7] px-1.5 py-0.5 text-[10px] font-medium text-[#57606A]">
            {platformLabel}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#8B949E]">
            Workspace
          </p>
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
            const isFocus = item.href === '/focus';
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center justify-between rounded-xl px-2.5 py-2 text-[13px] font-medium transition-colors',
                  active
                    ? 'bg-[#EAF5ED] text-[#2D6A43]'
                    : 'text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]',
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.href === '/skills' && skillsCount > 0 ? (
                  <span className="rounded-full bg-[#F3F5F7] px-1.5 py-0.5 text-[10px] font-semibold text-[#57606A] tabular-nums">
                    {skillsCount}
                  </span>
                ) : null}
                {isFocus && timerSession ? (
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      timerSession.status === 'ACTIVE'
                        ? 'bg-[#4F9A66] animate-pulse'
                        : 'bg-[#D29922]',
                    )}
                    title={timerSession.status === 'ACTIVE' ? 'Timer running' : 'Timer paused'}
                  />
                ) : null}
              </Link>
            );
          })}

          <div className="my-3 border-t border-[#EEF1F4]" />
          {SECONDARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center justify-between rounded-xl px-2.5 py-2 text-[13px] font-medium transition-colors',
                  active
                    ? 'bg-[#EAF5ED] text-[#2D6A43]'
                    : 'text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]',
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.href === '/profile' && pendingCount > 0 ? (
                  <span className="rounded-full bg-[#FFF8C5] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5200] tabular-nums">
                    {pendingCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Bottom User Card */}
        <div className="border-t border-[#EEF1F4] p-3">
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <Link
              href="/profile"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF5ED] text-[12px] font-semibold text-[#2D6A43]"
            >
              {initials}
            </Link>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold text-[#161B22]">
                {user?.profile?.displayName ?? user?.email ?? '10K SOAT User'}
              </p>
              <p className="truncate text-[10px] text-[#8B949E]">
                {user?.profile?.timezone ?? 'SQLite Offline Ready'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              title="Sign out"
              className="rounded-lg p-1.5 text-[#8B949E] hover:bg-[#F3F5F7] hover:text-[#CF222E] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#E5E8EB] bg-white px-6">
          <div className="flex items-center gap-2">
            {[
              { href: '/dashboard', label: 'Dashboard' },
              { href: '/planner', label: 'Planner' },
              { href: '/skills', label: 'Skills' },
              { href: '/focus', label: 'Focus' },
              { href: '/analytics', label: 'Analytics' },
            ].map((tab) => {
              const active = pathname === tab.href;
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={cn(
                    'rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors',
                    active
                      ? 'bg-[#F3F5F7] text-[#161B22]'
                      : 'text-[#57606A] hover:text-[#161B22]',
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {/* 2-Min Spark quick trigger */}
            <button
              type="button"
              onClick={() => navigate('/focus?preset=two_min')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] px-2.5 py-1.5 text-[12px] font-medium text-[#2D6A43] hover:bg-[#DCF0E1] cursor-pointer"
              title="Atomic Habits 2-Minute Rule starter"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>2-Min</span>
            </button>

            {/* Offline / SQLite Sync Pill */}
            <button
              type="button"
              onClick={() => void syncNow()}
              title={
                !isOnline
                  ? 'Offline — working from local SQLite'
                  : pendingCount > 0
                    ? `${pendingCount} changes queued in SQLite — click to sync`
                    : 'SQLite synced — click to refresh'
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer',
                !isOnline
                  ? 'border-[#F0D875] bg-[#FFF8C5] text-[#7A5200]'
                  : pendingCount > 0
                    ? 'border-[#CFE3FC] bg-[#EEF6FF] text-[#1A56DB]'
                    : 'border-[#E5E8EB] bg-[#FAFBFB] text-[#57606A] hover:bg-[#F3F5F7]',
              )}
            >
              {!isOnline ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
              )}
              <span>
                {!isOnline
                  ? pendingCount > 0
                    ? `Offline (${pendingCount})`
                    : 'Offline'
                  : isSyncing
                    ? 'Syncing...'
                    : pendingCount > 0
                      ? `Sync ${pendingCount}`
                      : 'Synced'}
              </span>
            </button>

            {/* Search / Command Palette */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E5E8EB] bg-[#F7F8FA] px-3 py-1.5 text-[12px] text-[#57606A] hover:bg-[#EEF1F4] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Search</span>
              <kbd className="rounded border border-[#D0D7DE] bg-white px-1 text-[10px] font-medium text-[#57606A]">
                Ctrl K
              </kbd>
            </button>

            {/* Notifications */}
            <Link
              href="/notifications"
              className="relative rounded-xl border border-[#E5E8EB] p-2 text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#4F9A66] px-1 text-[9px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </Link>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline ? (
          <div className="flex items-center justify-between border-b border-[#F0D875] bg-[#FFFBE6] px-6 py-2 text-[12px] text-[#7A5200]">
            <span className="flex items-center gap-2">
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span>
                Offline mode active — reading from local SQLite database. Focus sessions, tasks, and
                journal entries are queued and will sync automatically when you reconnect.
              </span>
            </span>
            {pendingCount > 0 ? (
              <span className="font-semibold tabular-nums">{pendingCount} queued</span>
            ) : null}
          </div>
        ) : null}

        <main className="flex-1 overflow-y-auto px-6 py-6">
          <div className="mx-auto max-w-[1220px]">{children}</div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
