import React from 'react';

type BadgeTone = 'neutral' | 'green' | 'amber' | 'danger';

const toneClasses: Record<BadgeTone, string> = {
  neutral: 'bg-[#F3F5F7] text-[#57606A] border-[#E5E8EB]',
  green: 'bg-[#EAF5ED] text-[#2D6A43] border-[#C8E6CE]',
  amber: 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
};

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
