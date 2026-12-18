import React from 'react';

export function TenKSoatLogo({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#161B22] text-white">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="12" cy="12" r="8" strokeOpacity="0.9" />
          <path d="M12 7.5V12l3 2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {!compact ? (
        <span className="text-[16px] font-bold tracking-tight text-[#161B22]">
          10K SOAT
        </span>
      ) : null}
    </div>
  );
}
