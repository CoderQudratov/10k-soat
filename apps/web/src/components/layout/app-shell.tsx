'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@10k-soat/api-client';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  FileText,
  Home,
  Layers,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings,
  Timer,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { useApi } from '@/providers/app-providers';
import { TenKSoatLogo } from '@/components/ui/logo';
import { CommandPalette } from '@/components/features/command-palette';

const SIDEBAR_PRIMARY = [
  { href: '/dashboard', label: 'Dashboard', icon: Home },
  { href: '/planner', label: 'Planner', icon: CheckSquare },
  { href: '/skills', label: 'My Skills', icon: Layers, badgeType: 'skills' as const },
  { href: '/focus', label: 'Focus Timer', icon: Timer, badgeType: 'activeTimer' as const },
  { href: '/sessions', label: 'Sessions', icon: FileText },
  { href: '/journal', label: 'Journal', icon: BookOpen },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/journey', label: 'Journey (10K)', icon: Compass },
  { href: '/achievements', label: 'Achievements', icon: Award },
];

const SIDEBAR_SECONDARY = [
  { href: '/calendar', label: 'Calendar', icon: Calendar },
  { href: '/settings', label: 'Settings', icon: Settings },
];

const TOP_TABS = [
  { href: '/dashboard', label: 'Dashboard', icon: Home },
  { href: '/planner', label: 'Planner', icon: CheckSquare },
  { href: '/skills', label: 'Skills', icon: Layers },
  { href: '/focus', label: 'Focus', icon: Timer },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const {
    client,
    queue,
    timer,
    hydrated,
    hasToken,
    refreshTokenPresence,
    isOnline,
    pendingCount,
    syncState,
    syncNow,
  } = useApi();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    if (hydrated && !hasToken) {
      router.replace('/auth/login');
    }
  }, [hydrated, hasToken, router]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    enabled: hydrated && hasToken,
    retry: false,
  });

  const skillsQuery = useQuery({
    queryKey: ['skills'],
    queryFn: () => client.listUserSkills(),
    enabled: hydrated && hasToken,
  });

  const activeSessionQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => client.getActiveSession(),
    enabled: hydrated && hasToken,
    refetchInterval: 30_000,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: () => client.listNotifications({ limit: 5, unreadOnly: true }),
    enabled: hydrated && hasToken,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    // Only a rejected session forces sign-in; network failures keep cached data visible.
    const err = meQuery.error;
    if (err instanceof ApiClientError && err.statusCode === 401) {
      refreshTokenPresence().then(() => router.replace('/auth/login'));
    }
  }, [meQuery.error, refreshTokenPresence, router]);

  const handleLogout = async () => {
    // Push any offline changes first, then drop local timer & queue so data never leaks across accounts.
    await syncNow().catch(() => undefined);
    await client.logout().catch(() => undefined);
    await timer.clear();
    await queue.clear();
    queryClient.clear();
    await refreshTokenPresence();
    router.replace('/auth/login');
  };

  if (!hydrated || !hasToken) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA]">
        <div className="flex items-center gap-2.5 text-[13px] text-[#57606A]">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#4F9A66] border-t-transparent" />
          Loading workspace...
        </div>
      </div>
    );
  }

  const activeSkillsCount = (skillsQuery.data?.data ?? []).filter(
    (s) => s.status === 'ACTIVE',
  ).length;
  const hasActiveSession = Boolean(activeSessionQuery.data?.data);
  const unreadCount = notificationsQuery.data?.data?.unreadCount ?? 0;
  const displayName = meQuery.data?.data?.profile?.displayName ?? meQuery.data?.data?.email ?? 'Learner';
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarLinks = () => (
    <div className="flex flex-1 flex-col justify-between">
      <div className="space-y-5">
        <div>
          <p className="px-3 pb-2 text-[11px] font-medium text-[#8B949E]">Workspace</p>
          <nav className="space-y-0.5">
            {SIDEBAR_PRIMARY.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#EEF1F4] font-semibold text-[#161B22]'
                      : 'text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`h-4 w-4 ${isActive ? 'text-[#161B22]' : 'text-[#57606A]'}`} />
                    {item.label}
                  </span>
                  {item.badgeType === 'skills' && activeSkillsCount > 0 ? (
                    <span className="rounded-full bg-[#ECEFF3] px-2 py-0.5 text-[11px] font-semibold text-[#57606A] tabular-nums">
                      {activeSkillsCount}
                    </span>
                  ) : null}
                  {item.badgeType === 'activeTimer' && hasActiveSession ? (
                    <span className="h-2 w-2 rounded-full bg-[#4F9A66]" title="Active session" />
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[#EEF1F4] pt-4">
          <nav className="space-y-0.5">
            {SIDEBAR_SECONDARY.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#EEF1F4] font-semibold text-[#161B22]'
                      : 'text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Bottom Profile Card */}
      <div className="mt-6 border-t border-[#EEF1F4] pt-3">
        <div className="flex items-center justify-between gap-2 rounded-xl px-2 py-2 hover:bg-[#F3F5F7]">
          <Link
            href="/profile"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 min-w-0 flex-1"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EAF5ED] text-[12px] font-semibold text-[#2D6A43] border border-[#C8E6CE]">
              {initials || <User className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-[#161B22]">{displayName}</p>
              <p className="truncate text-[11px] text-[#57606A]">
                {meQuery.data?.data?.profile?.timezone ?? 'UTC'}
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-[#57606A] hover:bg-[#ECEFF3] hover:text-[#161B22] cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[236px] lg:shrink-0 lg:flex-col lg:overflow-y-auto border-r border-[#E5E8EB] bg-white px-3 py-4">
        <div className="px-2 pb-5">
          <Link href="/dashboard">
            <TenKSoatLogo />
          </Link>
        </div>
        {renderSidebarLinks()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#161B22]/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-[260px] flex-col overflow-y-auto bg-white px-3 py-4 shadow-xl">
            <div className="flex items-center justify-between px-2 pb-5">
              <TenKSoatLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-[#57606A] hover:bg-[#F3F5F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarLinks()}
          </aside>
        </div>
      ) : null}

      {/* Main Content Column */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E5E8EB] bg-white px-4 lg:px-7">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-2 text-[#57606A] hover:bg-[#F3F5F7] lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <nav className="hidden md:flex items-center gap-1">
              {TOP_TABS.map((tab) => {
                const Icon = tab.icon;
                const active =
                  pathname === tab.href ||
                  (tab.href !== '/dashboard' && pathname.startsWith(`${tab.href}/`));
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] transition-colors ${
                      active
                        ? 'border border-[#E5E8EB] bg-[#F7F8FA] font-medium text-[#161B22]'
                        : 'text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex h-8 items-center gap-2 rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-3 text-[12px] text-[#57606A] hover:bg-[#F3F5F7] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-[#8B949E]" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden sm:inline rounded border border-[#E5E8EB] bg-white px-1.5 py-0.2 text-[10px] text-[#8B949E]">
                ⌘K
              </kbd>
            </button>

            <Link
              href="/notifications"
              aria-label="Notifications"
              className="relative rounded-lg p-2 text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22]"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#4F9A66]" />
              ) : null}
            </Link>

            <Link
              href="/profile"
              aria-label="Profile"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EAF5ED] text-[12px] font-semibold text-[#2D6A43] border border-[#C8E6CE]"
            >
              {initials || <User className="h-4 w-4" />}
            </Link>
          </div>
        </header>

        {/* Connectivity / Offline Sync Banner */}
        {!isOnline || pendingCount > 0 ? (
          <div
            role="status"
            aria-live="polite"
            className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-[12px] lg:px-7 ${
              isOnline
                ? 'border-[#C8E6CE] bg-[#EAF5ED] text-[#2D6A43]'
                : 'border-[#F5DFA6] bg-[#FFF8E6] text-[#8A5A00]'
            }`}
          >
            <span className="flex items-center gap-2">
              {isOnline ? <RefreshCw className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline
                ? syncState === 'error'
                  ? `${pendingCount} offline change${pendingCount === 1 ? '' : 's'} could not sync yet.`
                  : `Syncing ${pendingCount} offline change${pendingCount === 1 ? '' : 's'}…`
                : `You are offline. Showing cached data${
                    pendingCount > 0
                      ? ` · ${pendingCount} change${pendingCount === 1 ? '' : 's'} waiting to sync`
                      : ''
                  }.`}
            </span>
            {isOnline && syncState === 'error' ? (
              <button
                type="button"
                onClick={() => void syncNow()}
                className="rounded-md border border-[#C8E6CE] bg-white px-2 py-0.5 font-medium hover:bg-[#F3F5F7] cursor-pointer"
              >
                Retry sync
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Page Container */}
        <main className="mx-auto w-full max-w-[1160px] flex-1 px-4 py-6 lg:px-8">
          {children}
        </main>
      </div>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
