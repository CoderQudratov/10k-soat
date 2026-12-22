import React, { useEffect } from 'react';
import { AppShell } from './components/layout/app-shell.js';
import { LoadingState } from './components/ui/index.js';
import { RouterProvider, useRouter } from './lib/router.js';
import { DesktopProviders, useDesktopApp } from './providers/desktop-providers.js';
import {
  AchievementsPage,
  AnalyticsPage,
  CalendarPage,
  JourneyPage,
  NotificationsPage,
} from './pages/analytics-pages.js';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/auth/auth-pages.js';
import { DashboardPage } from './pages/dashboard-page.js';
import { FocusPage } from './pages/focus-page.js';
import { JournalPage } from './pages/journal-page.js';
import { OnboardingPage } from './pages/onboarding-page.js';
import { PlannerPage } from './pages/planner-page.js';
import { ProfilePage, SettingsPage } from './pages/profile-settings-pages.js';
import { SessionDetailPage, SessionsPage } from './pages/sessions-pages.js';
import { SkillDetailPage, SkillsPage } from './pages/skills-pages.js';

function AppRoutes() {
  const { ready, hasToken } = useDesktopApp();
  const { pathname, navigate } = useRouter();

  const isAuthRoute = pathname.startsWith('/auth/');

  useEffect(() => {
    if (!ready) return;
    if (!hasToken && !isAuthRoute) {
      navigate('/auth/login', { replace: true });
    } else if (hasToken && (pathname === '/' || isAuthRoute)) {
      navigate('/dashboard', { replace: true });
    }
  }, [ready, hasToken, isAuthRoute, pathname, navigate]);

  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F7F8FA]">
        <LoadingState label="Opening local SQLite workspace..." />
      </div>
    );
  }

  if (pathname === '/auth/register') return <RegisterPage />;
  if (pathname === '/auth/forgot-password') return <ForgotPasswordPage />;
  if (pathname === '/auth/login' || !hasToken) return <LoginPage />;

  const renderPage = () => {
    if (pathname === '/onboarding') return <OnboardingPage />;
    if (pathname === '/planner') return <PlannerPage />;
    if (pathname === '/focus' || pathname === '/timer') return <FocusPage />;
    if (pathname === '/skills') return <SkillsPage />;
    if (pathname.startsWith('/skills/')) {
      return <SkillDetailPage id={pathname.replace('/skills/', '')} />;
    }
    if (pathname === '/sessions') return <SessionsPage />;
    if (pathname.startsWith('/sessions/')) {
      return <SessionDetailPage id={pathname.replace('/sessions/', '')} />;
    }
    if (pathname === '/journal') return <JournalPage />;
    if (pathname === '/analytics') return <AnalyticsPage />;
    if (pathname === '/journey') return <JourneyPage />;
    if (pathname === '/achievements') return <AchievementsPage />;
    if (pathname === '/calendar') return <CalendarPage />;
    if (pathname === '/notifications') return <NotificationsPage />;
    if (pathname === '/profile' || pathname === '/sync') return <ProfilePage />;
    if (pathname === '/settings') return <SettingsPage />;
    return <DashboardPage />;
  };

  return <AppShell>{renderPage()}</AppShell>;
}

export function App() {
  return (
    <RouterProvider>
      <DesktopProviders>
        <AppRoutes />
      </DesktopProviders>
    </RouterProvider>
  );
}
