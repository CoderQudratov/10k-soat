'use client';

import React, { useMemo, useState } from 'react';
import { colors, formatDuration, getHeatmapLevel } from '@10k-soat/design-tokens';

export interface HeatmapDayItem {
  date: string;
  focusedSeconds: number;
  sessionsCount: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ActivityHeatmap({
  days,
  weeks = 26,
  selectedDate,
  onSelectDate,
}: {
  days: HeatmapDayItem[];
  weeks?: number;
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
}) {
  const [hovered, setHovered] = useState<HeatmapDayItem | null>(null);

  const { columns, monthHeaders } = useMemo(() => {
    const map = new Map(days.map((d) => [d.date, d]));
    const today = new Date();
    const endUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    // Align end to Saturday so full weeks render cleanly
    const endDow = endUtc.getUTCDay();
    const totalDays = weeks * 7;
    const startUtc = new Date(endUtc.getTime() - (totalDays - 1 - (6 - endDow) + 6 - endDow) * 86_400_000);
    // Walk back to Sunday of the first column
    const startDow = startUtc.getUTCDay();
    const gridStart = new Date(startUtc.getTime() - startDow * 86_400_000);

    const cols: Array<Array<HeatmapDayItem & { isFuture: boolean }>> = [];
    const months: Array<{ colIndex: number; label: string }> = [];
    let lastMonth = -1;

    for (let w = 0; w < weeks; w++) {
      const col: Array<HeatmapDayItem & { isFuture: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(gridStart.getTime() + (w * 7 + d) * 86_400_000);
        const iso = cur.toISOString().slice(0, 10);
        const isFuture = cur.getTime() > endUtc.getTime();
        if (d === 0) {
          const m = cur.getUTCMonth();
          if (m !== lastMonth) {
            months.push({ colIndex: w, label: MONTHS[m]! });
            lastMonth = m;
          }
        }
        const entry = map.get(iso);
        col.push({
          date: iso,
          focusedSeconds: entry?.focusedSeconds ?? 0,
          sessionsCount: entry?.sessionsCount ?? 0,
          isFuture,
        });
      }
      cols.push(col);
    }

    return { columns: cols, monthHeaders: months };
  }, [days, weeks]);

  return (
    <div className="w-full overflow-x-auto">
      <div className="inline-flex flex-col gap-1.5 min-w-max">
        {/* Month headers */}
        <div className="flex items-center pl-8 text-[11px] text-[#57606A]">
          <div className="relative h-4" style={{ width: columns.length * 14 }}>
            {monthHeaders.map((m) => (
              <span
                key={`${m.colIndex}-${m.label}`}
                className="absolute top-0"
                style={{ left: m.colIndex * 14 }}
              >
                {m.label}
              </span>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="flex items-start gap-2">
          <div className="grid grid-rows-7 gap-[3px] text-[10px] text-[#8B949E] leading-[11px] w-6 text-right pr-1">
            <span />
            <span>Mon</span>
            <span />
            <span>Wed</span>
            <span />
            <span>Fri</span>
            <span />
          </div>

          <div className="flex gap-[3px]">
            {columns.map((col, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                {col.map((cell) => {
                  const level = cell.isFuture ? 0 : getHeatmapLevel(cell.focusedSeconds);
                  const bg = cell.isFuture ? 'transparent' : colors.heatmap[level];
                  const isSelected = selectedDate === cell.date;
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      disabled={cell.isFuture}
                      onMouseEnter={() => !cell.isFuture && setHovered(cell)}
                      onMouseLeave={() => setHovered(null)}
                      onClick={() => !cell.isFuture && onSelectDate?.(cell.date)}
                      title={`${cell.date}: ${formatDuration(cell.focusedSeconds)} (${cell.sessionsCount} sessions)`}
                      aria-label={`${cell.date}: ${formatDuration(cell.focusedSeconds)}`}
                      className={`h-[11px] w-[11px] rounded-[2.5px] transition-transform ${
                        cell.isFuture
                          ? 'cursor-default'
                          : 'cursor-pointer hover:scale-125'
                      } ${isSelected ? 'ring-2 ring-[#161B22] ring-offset-1' : ''}`}
                      style={{ backgroundColor: bg }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Footer legend + hover info */}
        <div className="mt-1.5 flex items-center justify-between gap-4 text-[11px] text-[#57606A]">
          <span className="min-h-[16px]">
            {hovered ? (
              <span>
                <strong className="font-medium text-[#161B22]">{hovered.date}</strong>:{' '}
                {formatDuration(hovered.focusedSeconds)} ({hovered.sessionsCount} sessions)
              </span>
            ) : (
              'Hover or click any day to inspect practice activity'
            )}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <span>Less</span>
            {colors.heatmap.map((hex, i) => (
              <span
                key={i}
                className="inline-block h-[10px] w-[10px] rounded-[2px]"
                style={{ backgroundColor: hex }}
              />
            ))}
            <span>More</span>
          </div>
        </div>
      </div>
    </div>
  );
}
