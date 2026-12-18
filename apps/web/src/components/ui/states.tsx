'use client';

import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './button';

export function SkeletonCard({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-[14px] border border-[#E5E8EB] bg-white p-5 ${className}`}
    >
      <div className="h-3.5 w-24 rounded bg-[#ECEFF3]" />
      <div className="mt-3 h-7 w-32 rounded bg-[#ECEFF3]" />
      <div className="mt-2 h-3 w-40 rounded bg-[#F3F5F7]" />
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="divide-y divide-[#EEF1F4]">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-3 animate-pulse">
          <div className="space-y-1.5">
            <div className="h-3.5 w-48 rounded bg-[#ECEFF3]" />
            <div className="h-2.5 w-28 rounded bg-[#F3F5F7]" />
          </div>
          <div className="h-6 w-16 rounded-full bg-[#F3F5F7]" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#D0D7DE] bg-white px-6 py-10 text-center">
      {icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#EAF5ED] text-[#4F9A66]">
          {icon}
        </div>
      ) : null}
      <h3 className="text-[14px] font-semibold text-[#161B22]">{title}</h3>
      <p className="mt-1 max-w-sm text-[13px] text-[#57606A]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message = 'Something went wrong while loading data.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-[#FECACA] bg-[#FEF2F2]/60 px-6 py-8 text-center">
      <AlertCircle className="h-6 w-6 text-[#DC2626]" />
      <p className="mt-2 text-[13px] font-medium text-[#161B22]">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </Button>
      ) : null}
    </div>
  );
}
