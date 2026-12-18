'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { getOrCreateWebDeviceIdentifier } from '@/lib/api';
import { useApi } from '@/providers/app-providers';
import { TenKSoatLogo } from '@/components/ui/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client, refreshTokenPresence } = useApi();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await client.login({
        email: email.trim(),
        password,
        device: {
          deviceIdentifier: getOrCreateWebDeviceIdentifier(),
          platform: 'WEB',
          name: '10K SOAT Web',
        },
      });
      await refreshTokenPresence();
      await queryClient.invalidateQueries();
      router.replace('/dashboard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F8FA] px-4 py-10">
      <div className="w-full max-w-[400px] space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link href="/">
            <TenKSoatLogo />
          </Link>
          <h1 className="mt-4 text-[22px] font-bold tracking-tight text-[#161B22]">
            Sign in to 10K SOAT
          </h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Continue building your expertise across Web &amp; Mobile.
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />

            <div className="flex justify-end">
              <Link href="/auth/recover" className="text-[12px] font-medium text-[#4F9A66] hover:underline">
                Forgot password?
              </Link>
            </div>

            {errorMsg ? (
              <p className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#DC2626]" role="alert">
                {errorMsg}
              </p>
            ) : null}

            <Button type="submit" size="lg" className="w-full" loading={loading}>
              Sign In
            </Button>
          </form>
        </Card>

        <p className="text-center text-[13px] text-[#57606A]">
          New to 10K SOAT?{' '}
          <Link href="/auth/register" className="font-medium text-[#4F9A66] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
