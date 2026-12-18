'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Layers,
  Play,
  Timer,
} from 'lucide-react';
import { useApi } from '@/providers/app-providers';
import { TenKSoatLogo } from '@/components/ui/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CircularProgress } from '@/components/ui/progress';
import { PracticeBarChart } from '@/components/ui/bar-chart';
import { JourneyStepper } from '@/components/ui/journey-stepper';

const SAMPLE_WEEK = [
  { date: 'Mon', label: 'Mon', focusedSeconds: 2400, sessionsCount: 1 },
  { date: 'Tue', label: 'Tue', focusedSeconds: 3600, sessionsCount: 2 },
  { date: 'Wed', label: 'Wed', focusedSeconds: 7200, sessionsCount: 3 },
  { date: 'Thu', label: 'Thu', focusedSeconds: 4500, sessionsCount: 2 },
  { date: 'Fri', label: 'Fri', focusedSeconds: 1800, sessionsCount: 1 },
  { date: 'Sat', label: 'Sat', focusedSeconds: 4200, sessionsCount: 2 },
  { date: 'Sun', label: 'Sun', focusedSeconds: 3900, sessionsCount: 2 },
];

const KEY_FEATURES = [
  'GitHub-style activity heatmap',
  'Issue-like session history',
  'Multi-skill progress tracking',
  'Focus timer (Pomodoro, Deep Work, Flowtime)',
  'Analytics & consistency insights',
  'Customizable mastery journey (default 10,000h)',
];

export default function LandingPage() {
  const { hydrated, hasToken } = useApi();

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#161B22]">
      {/* Top Header matching reference */}
      <header className="border-b border-[#E5E8EB] bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-4">
            <TenKSoatLogo />
            <div className="hidden sm:block border-l border-[#E5E8EB] pl-4">
              <p className="text-[13px] font-semibold text-[#161B22]">
                Mastery &amp; Focus Tracking
              </p>
              <p className="text-[12px] text-[#57606A]">
                Track practice. Build skills. Reach 10,000 hours.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden lg:flex items-center gap-2 mr-2">
              {[
                { label: 'Focus Timer', icon: Timer },
                { label: 'Skill Tracking', icon: Layers },
                { label: 'Analytics', icon: BarChart3 },
                { label: '10,000h Journey', icon: BookOpen },
              ].map((pill) => {
                const Icon = pill.icon;
                return (
                  <span
                    key={pill.label}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-2.5 py-1.5 text-[12px] text-[#57606A]"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#4F9A66]" />
                    {pill.label}
                  </span>
                );
              })}
            </div>

            {hydrated && hasToken ? (
              <Link href="/dashboard">
                <Button size="md">
                  Open Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link href="/auth/login">
                  <Button variant="secondary" size="md">
                    Sign In
                  </Button>
                </Link>
                <Link href="/auth/register">
                  <Button size="md">
                    Start Tracking
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Hero */}
      <main className="mx-auto max-w-[1200px] px-5 py-10 space-y-8">
        <section className="rounded-2xl border border-[#E5E8EB] bg-white p-8 md:p-10 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="max-w-2xl space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8E6CE] bg-[#EAF5ED] px-3 py-1 text-[12px] font-medium text-[#2D6A43]">
              Cross-Platform Web &amp; Mobile Synchronized Workspace
            </span>
            <h1 className="text-[32px] md:text-[38px] font-bold tracking-tight leading-[1.15] text-[#161B22]">
              Deliberate practice, measured to the exact focused minute.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#57606A]">
              Build deep expertise with an event-sourced focus timer that excludes breaks and pauses,
              GitHub-style activity heatmaps, structured practice journals, and customizable hour
              benchmarks.
            </p>
            <p className="text-[12px] text-[#8B949E]">
              Note: 10,000 hours is a customizable tracking benchmark (from 1h to 100,000h), not a
              scientific guarantee of mastery.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {hydrated && hasToken ? (
                <Link href="/dashboard">
                  <Button size="lg">
                    Go to Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              ) : (
                <>
                  <Link href="/auth/register">
                    <Button size="lg">
                      Create Free Account
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Link href="/auth/login">
                    <Button variant="secondary" size="lg">
                      Sign In to Existing Account
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Bottom 4-Card Strip matching reference */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.45fr]">
          <Card>
            <h2 className="text-[14px] font-semibold text-[#161B22]">Key Features</h2>
            <ul className="mt-3 space-y-2.5">
              {KEY_FEATURES.map((feat) => (
                <li key={feat} className="flex items-start gap-2 text-[12px] text-[#57606A]">
                  <CheckCircle2 className="h-4 w-4 text-[#4F9A66] shrink-0 mt-0.5" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <h2 className="text-[14px] font-semibold text-[#161B22]">Focus Timer</h2>
            <div className="mt-2 rounded-lg border border-[#E5E8EB] bg-[#F7F8FA] px-3 py-1.5 text-[12px] text-[#57606A]">
              Pomodoro (25/5)
            </div>
            <div className="mt-4 flex items-center justify-center gap-4">
              <CircularProgress percent={72} size={86} strokeWidth={7}>
                <span className="text-[11px] font-medium text-[#4F9A66]">Focus</span>
              </CircularProgress>
              <div>
                <p className="text-[28px] font-bold tracking-tight text-[#161B22] tabular-nums">
                  25:00
                </p>
                <p className="text-[12px] text-[#57606A]">Backend Development</p>
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#4F9A66] text-white">
                <Play className="h-4 w-4 fill-current ml-0.5" />
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#161B22]">Analytics (Weekly)</h2>
              <span className="text-[12px] font-semibold text-[#2D6A43] tabular-nums">7h 40m</span>
            </div>
            <div className="mt-3">
              <PracticeBarChart data={SAMPLE_WEEK} height={110} />
            </div>
          </Card>

          <Card>
            <h2 className="text-[14px] font-semibold text-[#161B22]">10K Journey</h2>
            <p className="mt-1 text-[12px] text-[#57606A]">
              Track every milestone from your first 100h habit to 10,000h.
            </p>
            <div className="mt-4">
              <JourneyStepper totalHours={1240} compact />
            </div>
          </Card>
        </section>
      </main>
    </div>
  );
}
