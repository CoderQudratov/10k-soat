import React from 'react';
import { Check } from 'lucide-react';
import { JOURNEY_MILESTONES } from '@10k-soat/design-tokens';

export function JourneyStepper({
  totalHours,
  milestones = JOURNEY_MILESTONES,
  compact = false,
}: {
  totalHours: number;
  milestones?: ReadonlyArray<{ hours: number; label: string }>;
  compact?: boolean;
}) {
  const maxMilestone = milestones[milestones.length - 1]?.hours ?? 10000;
  const reachedCount = milestones.filter((m) => totalHours >= m.hours).length;
  const fillPercent =
    milestones.length <= 1
      ? 0
      : Math.min(100, Math.max(0, ((reachedCount - 0.5) / (milestones.length - 1)) * 100));

  return (
    <div className="w-full overflow-x-auto py-2">
      <div className={`relative ${compact ? 'min-w-0' : 'min-w-[540px]'}`}>
        {/* Background track */}
        <div
          className={`absolute h-[2px] bg-[#E5E8EB] ${
            compact ? 'left-4 right-4 top-2.5' : 'left-6 right-6 top-3'
          }`}
        />
        {/* Green filled track */}
        <div
          className={`absolute h-[2px] bg-[#4F9A66] transition-all duration-300 ${
            compact ? 'left-4 top-2.5' : 'left-6 top-3'
          }`}
          style={{
            width:
              totalHours >= maxMilestone
                ? compact
                  ? 'calc(100% - 32px)'
                  : 'calc(100% - 48px)'
                : reachedCount === 0
                  ? '0%'
                  : compact
                    ? `calc(${fillPercent}% - 16px)`
                    : `calc(${fillPercent}% - 24px)`,
          }}
        />

        <div className={`relative grid grid-cols-6 ${compact ? 'gap-1' : 'gap-2'}`}>
          {milestones.map((m, idx) => {
            const reached = totalHours >= m.hours;
            const isNext = !reached && (idx === 0 || totalHours >= milestones[idx - 1]!.hours);
            return (
              <div key={m.hours} className="flex flex-col items-center text-center">
                <div
                  className={`flex items-center justify-center rounded-full border-2 transition-colors ${
                    compact ? 'h-5 w-5' : 'h-6 w-6'
                  } ${
                    reached
                      ? 'border-[#4F9A66] bg-[#4F9A66] text-white'
                      : isNext
                        ? 'border-[#4F9A66] bg-white ring-4 ring-[#EAF5ED]'
                        : 'border-[#D0D7DE] bg-white'
                  }`}
                >
                  {reached ? (
                    <Check className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} stroke-[2.5]`} />
                  ) : null}
                </div>
                <span
                  className={`mt-2 font-semibold text-[#161B22] tabular-nums ${
                    compact ? 'text-[11px]' : 'text-[12px]'
                  }`}
                >
                  {m.hours.toLocaleString()}h
                </span>
                <span
                  className={`mt-0.5 text-[#57606A] leading-tight ${
                    compact ? 'text-[10px]' : 'text-[11px]'
                  }`}
                >
                  {m.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
