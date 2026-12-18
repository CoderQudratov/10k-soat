'use client';

import React, { useState } from 'react';
import { formatDuration } from '@10k-soat/design-tokens';

export interface BarChartPoint {
  date: string;
  label: string;
  focusedSeconds: number;
  sessionsCount: number;
}

export function PracticeBarChart({
  data,
  height = 156,
}: {
  data: BarChartPoint[];
  height?: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.focusedSeconds));

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between min-h-[20px] text-[12px] text-[#57606A]">
        {hoveredIdx !== null && data[hoveredIdx] ? (
          <span>
            <strong className="text-[#161B22]">{data[hoveredIdx]!.date}</strong> —{' '}
            {formatDuration(data[hoveredIdx]!.focusedSeconds)} ({data[hoveredIdx]!.sessionsCount}{' '}
            sessions)
          </span>
        ) : (
          <span>Daily focused practice distribution</span>
        )}
      </div>
      <div
        className="flex items-end gap-2 border-b border-[#EEF1F4] pb-2"
        style={{ height }}
      >
        {data.map((pt, idx) => {
          const pct = pt.focusedSeconds > 0 ? Math.max(6, (pt.focusedSeconds / maxVal) * 100) : 4;
          const isPeak = pt.focusedSeconds > 0 && pt.focusedSeconds === maxVal;
          const barColor =
            pt.focusedSeconds === 0
              ? '#EBEDF0'
              : isPeak
                ? '#2D6A43'
                : pt.focusedSeconds >= maxVal * 0.6
                  ? '#4F9A66'
                  : '#A7D7B4';

          return (
            <div
              key={pt.date}
              className="group flex flex-1 flex-col items-center justify-end h-full min-w-0"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div
                className="w-full max-w-[34px] rounded-t-md transition-all duration-200 group-hover:opacity-90"
                style={{
                  height: `${pct}%`,
                  backgroundColor: barColor,
                }}
                title={`${pt.date}: ${formatDuration(pt.focusedSeconds)}`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2">
        {data.map((pt, idx) => {
          const showLabel = data.length <= 10 || idx % Math.ceil(data.length / 7) === 0;
          return (
            <div key={pt.date} className="flex-1 text-center text-[11px] text-[#8B949E] truncate">
              {showLabel ? pt.label : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}
