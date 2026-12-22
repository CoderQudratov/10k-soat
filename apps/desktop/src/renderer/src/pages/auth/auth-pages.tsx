import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Database, Lock, Mail, Server, User } from 'lucide-react';
import { getPlatformLabel } from '../../lib/desktop-runtime.js';
import { Link, useRouter } from '../../lib/router.js';
import { useDesktopApp } from '../../providers/desktop-providers.js';
import { Button, Card, Input, TenKSoatLogo } from '../../components/ui/index.js';

function AuthFrame({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  const { apiBaseUrl, updateApiBaseUrl, appInfo, platformLabel } = useDesktopApp();
  const [showServer, setShowServer] = useState(false);
  const [draftUrl, setDraftUrl] = useState(apiBaseUrl);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA] p-6">
      <div className="w-full max-w-[430px] space-y-5">
        <div className="flex flex-col items-center text-center">
          <TenKSoatLogo />
          <h1 className="mt-4 text-[22px] font-bold tracking-tight text-[#161B22]">{title}</h1>
          <p className="mt-1 text-[13px] text-[#57606A]">{subtitle}</p>
        </div>

        <Card padding="lg" className="shadow-sm">
          {children}
        </Card>

        <div className="text-center text-[13px] text-[#57606A]">{footer}</div>

        {/* Collapsible Backend Endpoint & Local SQLite Info */}
        <div className="rounded-xl border border-[#E5E8EB] bg-white px-4 py-2.5">
          <button
            type="button"
            onClick={() => {
              setDraftUrl(apiBaseUrl);
              setShowServer((v) => !v);
            }}
            className="flex w-full items-center justify-between text-[11px] font-medium text-[#57606A] hover:text-[#161B22] cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-[#4F9A66]" />
              <span>
                10K SOAT Desktop ({platformLabel}) · SQLite Offline Ready
              </span>
            </span>
            {showServer ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showServer ? (
            <div className="mt-3 space-y-2 border-t border-[#EEF1F4] pt-3">
              <Input
                label="Backend API URL"
                value={draftUrl}
                onChange={(e) => setDraftUrl(e.target.value)}
                placeholder="https://10k-soat-api.vercel.app/api/v1"
              />
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-[10px] text-[#8B949E]">
                  <Server className="h-3 w-3" />
                  {appInfo?.dbPath ? 'Local SQLite active' : 'Preview storage'}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await updateApiBaseUrl(draftUrl);
                    setSavedMsg('Saved');
                    window.setTimeout(() => setSavedMsg(null), 2000);
                  }}
                >
                  {savedMsg ?? 'Save URL'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { client, markAuthenticated, deviceId, appInfo } = useDesktopApp();
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await client.login({
        email: email.trim(),
        password,
        device: deviceId
          ? {
              deviceIdentifier: deviceId,
              platform: 'WEB',
              name: `10K SOAT Desktop (${getPlatformLabel(appInfo)})`,
              appVersion: appInfo?.appVersion ?? '1.0.0',
            }
          : undefined,
      });
      await markAuthenticated();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      subtitle="Sign in to sync your skills, tasks, and focus sessions across Desktop, Web, and Mobile."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link href="/auth/register" className="font-semibold text-[#2D6A43] hover:underline">
            Create one
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
        <div className="relative">
          <Input
            label="Email address"
            type="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          <Mail className="pointer-events-none absolute right-3 top-[34px] h-4 w-4 text-[#8B949E]" />
        </div>
        <div className="relative">
          <Input
            label="Password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
          <Lock className="pointer-events-none absolute right-3 top-[34px] h-4 w-4 text-[#8B949E]" />
        </div>

        <div className="flex items-center justify-end">
          <Link href="/auth/forgot-password" className="text-[12px] font-medium text-[#2D6A43] hover:underline">
            Forgot password?
          </Link>
        </div>

        {error ? (
          <div className="rounded-xl border border-[#F5C2C7] bg-[#FFF5F5] px-3 py-2 text-[12px] text-[#CF222E]">
            {error}
          </div>
        ) : null}

        <Button type="submit" size="lg" loading={loading} className="w-full">
          Sign In
        </Button>
      </form>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const { client, markAuthenticated, deviceId, appInfo } = useDesktopApp();
  const { navigate } = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      await client.register({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
        timezone: tz,
        device: deviceId
          ? {
              deviceIdentifier: deviceId,
              platform: 'WEB',
              name: `10K SOAT Desktop (${getPlatformLabel(appInfo)})`,
              appVersion: appInfo?.appVersion ?? '1.0.0',
            }
          : undefined,
      });
      await markAuthenticated();
      navigate('/onboarding', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Create your 10K SOAT account"
      subtitle="Start tracking deliberate practice with local SQLite offline sync."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/auth/login" className="font-semibold text-[#2D6A43] hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
        <div className="relative">
          <Input
            label="Full name"
            required
            autoFocus
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Doston Qudratov"
          />
          <User className="pointer-events-none absolute right-3 top-[34px] h-4 w-4 text-[#8B949E]" />
        </div>
        <Input
          label="Email address"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />
        <Input
          label="Password (min. 8 characters)"
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
        />

        {error ? (
          <div className="rounded-xl border border-[#F5C2C7] bg-[#FFF5F5] px-3 py-2 text-[12px] text-[#CF222E]">
            {error}
          </div>
        ) : null}

        <Button type="submit" size="lg" loading={loading} className="w-full">
          Create Account
        </Button>
      </form>
    </AuthFrame>
  );
}

export function ForgotPasswordPage() {
  const { client } = useDesktopApp();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await client.requestPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame
      title="Reset password"
      subtitle="Enter your account email and we will send recovery instructions."
      footer={
        <Link href="/auth/login" className="font-semibold text-[#2D6A43] hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="rounded-xl border border-[#C8E6CE] bg-[#EAF5ED] p-4 text-[13px] text-[#2D6A43]">
          If an account exists for <strong>{email}</strong>, password reset instructions have been
          issued.
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => void onSubmit(e)}>
          <Input
            label="Email address"
            type="email"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          {error ? <p className="text-[12px] text-[#CF222E]">{error}</p> : null}
          <Button type="submit" size="lg" loading={loading} className="w-full">
            Send Reset Link
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}
