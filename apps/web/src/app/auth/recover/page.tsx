'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { useApi } from '@/providers/app-providers';
import { TenKSoatLogo } from '@/components/ui/logo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function RecoverPasswordPage() {
  const { client } = useApi();
  const [step, setStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devPreview, setDevPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await client.requestPasswordReset(email.trim());
      if (res.data.tokenPreview) {
        setDevPreview(res.data.tokenPreview);
        setToken(res.data.tokenPreview);
      }
      setStep('confirm');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      await client.confirmPasswordReset(token.trim(), newPassword);
      setStep('done');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F8FA] px-4 py-10">
      <div className="w-full max-w-[420px] space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link href="/">
            <TenKSoatLogo />
          </Link>
          <h1 className="mt-4 text-[22px] font-bold tracking-tight text-[#161B22]">
            Reset your password
          </h1>
          <p className="mt-1 text-[13px] text-[#57606A]">
            Request a single-use recovery token and set a new password.
          </p>
        </div>

        <Card>
          {step === 'request' ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <Input
                label="Account Email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {errorMsg ? (
                <p className="text-[12px] text-[#DC2626]" role="alert">
                  {errorMsg}
                </p>
              ) : null}
              <Button type="submit" size="lg" className="w-full" loading={loading}>
                Send Reset Token
              </Button>
            </form>
          ) : step === 'confirm' ? (
            <form onSubmit={handleConfirm} className="space-y-4">
              {devPreview ? (
                <div className="rounded-lg border border-[#C8E6CE] bg-[#EAF5ED] p-3 text-[12px] text-[#2D6A43]">
                  Development preview token pre-filled from API: <code className="break-all">{devPreview}</code>
                </div>
              ) : (
                <p className="text-[12px] text-[#57606A]">
                  Check your email inbox for the password reset token.
                </p>
              )}
              <Input
                label="Reset Token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
              <Input
                label="New Password"
                type="password"
                placeholder="Minimum 8 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              {errorMsg ? (
                <p className="text-[12px] text-[#DC2626]" role="alert">
                  {errorMsg}
                </p>
              ) : null}
              <Button type="submit" size="lg" className="w-full" loading={loading}>
                Confirm Password Reset
              </Button>
            </form>
          ) : (
            <div className="flex flex-col items-center py-4 text-center space-y-3">
              <CheckCircle2 className="h-8 w-8 text-[#4F9A66]" />
              <p className="text-[14px] font-semibold text-[#161B22]">
                Password reset complete
              </p>
              <p className="text-[13px] text-[#57606A]">
                All previous sessions have been revoked for security.
              </p>
              <Link href="/auth/login" className="w-full">
                <Button size="lg" className="w-full">
                  Sign In with New Password
                </Button>
              </Link>
            </div>
          )}
        </Card>

        <p className="text-center text-[13px] text-[#57606A]">
          <Link href="/auth/login" className="font-medium text-[#4F9A66] hover:underline">
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
