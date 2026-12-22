import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Inbox,
  Loader2,
  X,
} from 'lucide-react';
import {
  JOURNEY_MILESTONES,
  colors,
  formatDuration,
  getHeatmapLevel,
} from '@10k-soat/design-tokens';
import { cn } from '../../lib/desktop-runtime.js';

export function TenKSoatLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#161B22] text-white shadow-xs">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="12" cy="12" r="8" strokeOpacity="0.9" />
          <path d="M12 7.5V12l3 2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      {!compact ? (
        <span className="text-[15px] font-bold tracking-tight text-[#161B22]">10K SOAT</span>
      ) : null}
    </div>
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

const BUTTON_VARIANTS: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary:
    'bg-[#4F9A66] text-white hover:bg-[#3D8252] border border-[#4F9A66] shadow-[0_1px_2px_rgba(45,106,67,0.18)]',
  secondary:
    'bg-[#F3F5F7] text-[#161B22] hover:bg-[#E7EBEF] border border-[#E5E8EB]',
  outline: 'bg-white text-[#161B22] hover:bg-[#F7F8FA] border border-[#D0D7DE]',
  ghost: 'bg-transparent text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22] border border-transparent',
  danger: 'bg-[#FFF5F5] text-[#CF222E] hover:bg-[#FFE3E3] border border-[#F5C2C7]',
};

const BUTTON_SIZES: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-8 px-3 text-[12px] rounded-xl gap-1.5',
  md: 'h-9 px-3.5 text-[13px] rounded-xl gap-2',
  lg: 'h-11 px-5 text-[14px] rounded-2xl gap-2',
};

export function Button({
  className = '',
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150 ease-out active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function Card({
  className = '',
  padding = 'md',
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { padding?: 'none' | 'sm' | 'md' | 'lg' }) {
  const padMap = { none: '', sm: 'p-4', md: 'p-5', lg: 'p-6' };
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#E5E8EB] bg-white shadow-[0_1px_2px_rgba(22,27,34,0.03)]',
        padMap[padding],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  className = '',
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 mb-4', className)}>
      <div className="flex items-center gap-2 min-w-0">
        {icon ? <span className="text-[#57606A] shrink-0">{icon}</span> : null}
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-[#161B22] truncate">{title}</h3>
          {subtitle ? <p className="text-[12px] text-[#57606A] mt-0.5">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Badge({
  children,
  variant = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  variant?: 'neutral' | 'green' | 'amber' | 'red' | 'blue';
  className?: string;
}) {
  const map = {
    neutral: 'bg-[#F3F5F7] text-[#57606A] border-[#E5E8EB]',
    green: 'bg-[#EAF5ED] text-[#2D6A43] border-[#C8E6CE]',
    amber: 'bg-[#FFF8C5] text-[#7A5200] border-[#F0D875]',
    red: 'bg-[#FFEBE9] text-[#CF222E] border-[#F5C2C7]',
    blue: 'bg-[#EEF6FF] text-[#1A56DB] border-[#CFE3FC]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        map[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Input({
  label,
  error,
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  return (
    <label className="block w-full">
      {label ? (
        <span className="mb-1.5 block text-[12px] font-medium text-[#161B22]">{label}</span>
      ) : null}
      <input
        className={cn(
          'h-10 w-full rounded-xl border border-[#D0D7DE] bg-white px-3 text-[13px] text-[#161B22] placeholder:text-[#8B949E] transition-colors focus:border-[#4F9A66] focus:outline-none',
          error ? 'border-[#CF222E]' : '',
          className,
        )}
        {...props}
      />
      {error ? <span className="mt-1 block text-[11px] text-[#CF222E]">{error}</span> : null}
    </label>
  );
}

export function Textarea({
  label,
  error,
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; error?: string }) {
  return (
    <label className="block w-full">
      {label ? (
        <span className="mb-1.5 block text-[12px] font-medium text-[#161B22]">{label}</span>
      ) : null}
      <textarea
        className={cn(
          'min-h-[88px] w-full rounded-xl border border-[#D0D7DE] bg-white px-3 py-2.5 text-[13px] text-[#161B22] placeholder:text-[#8B949E] transition-colors focus:border-[#4F9A66] focus:outline-none',
          error ? 'border-[#CF222E]' : '',
          className,
        )}
        {...props}
      />
      {error ? <span className="mt-1 block text-[11px] text-[#CF222E]">{error}</span> : null}
    </label>
  );
}

export function Select({
  label,
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block w-full">
      {label ? (
        <span className="mb-1.5 block text-[12px] font-medium text-[#161B22]">{label}</span>
      ) : null}
      <select
        className={cn(
          'h-10 w-full rounded-xl border border-[#D0D7DE] bg-white px-3 text-[13px] text-[#161B22] transition-colors focus:border-[#4F9A66] focus:outline-none',
          className,
        )}
        {...props}
      >
        {children}
      </select>
    </label>
  );
}

export function ProgressBar({
  value,
  max = 100,
  height = 'sm',
  colorHex = '#4F9A66',
  className = '',
}: {
  value: number;
  max?: number;
  height?: 'xs' | 'sm' | 'md';
  colorHex?: string;
  className?: string;
}) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  const hClass = height === 'xs' ? 'h-1.5' : height === 'md' ? 'h-2.5' : 'h-2';
  return (
    <div className={cn('w-full overflow-hidden rounded-full bg-[#EEF1F4]', hClass, className)}>
      <div
        className="h-full rounded-full transition-all duration-300 ease-out"
        style={{ width: `${pct}%`, backgroundColor: colorHex }}
      />
    </div>
  );
}

export function CircularTimerRing({
  progress,
  size = 228,
  strokeWidth = 10,
  activeColor = '#4F9A66',
  trackColor = '#E8ECEF',
  children,
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  activeColor?: string;
  trackColor?: string;
  children: React.ReactNode;
}) {
  const clamped = Math.min(1, Math.max(0, progress));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={activeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
        {children}
      </div>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'w-full rounded-2xl border border-[#E5E8EB] bg-white shadow-xl overflow-hidden',
          maxWidth,
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EEF1F4] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[#161B22]">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[12px] text-[#57606A]">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#57606A] hover:bg-[#F3F5F7] hover:text-[#161B22] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function LoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-[#57606A]">
      <Loader2 className="h-5 w-5 animate-spin text-[#4F9A66]" />
      <span className="mt-2.5 text-[13px]">{label}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-[#F5C2C7] bg-[#FFF8F8] px-6 py-8 text-center">
      <AlertCircle className="h-6 w-6 text-[#CF222E]" />
      <p className="mt-2 text-[13px] font-medium text-[#161B22]">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D0D7DE] bg-[#FAFBFB] px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#EAF5ED] text-[#4F9A66]">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <h4 className="text-[14px] font-semibold text-[#161B22]">{title}</h4>
      {description ? <p className="mt-1 max-w-sm text-[12px] text-[#57606A]">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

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
  referenceDateKey,
}: {
  days: HeatmapDayItem[];
  weeks?: number;
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  referenceDateKey?: string;
}) {
  const [hovered, setHovered] = useState<HeatmapDayItem | null>(null);

  const { columns, monthHeaders } = useMemo(() => {
    const map = new Map(days.map((d) => [d.date, d]));
    const today = new Date();
    let endUtc: Date;
    if (referenceDateKey && /^\d{4}-\d{2}-\d{2}$/.test(referenceDateKey)) {
      const [y, m, d] = referenceDateKey.split('-').map(Number);
      endUtc = new Date(Date.UTC(y!, m! - 1, d!));
    } else {
      endUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
    }
    const endDow = endUtc.getUTCDay();
    const endOfCurrentWeek = new Date(endUtc.getTime() + (6 - endDow) * 86_400_000);
    const gridStart = new Date(endOfCurrentWeek.getTime() - (weeks * 7 - 1) * 86_400_000);

    const cols: Array<Array<HeatmapDayItem & { isFuture: boolean }>> = [];
    const months: Array<{ colIndex: number; label: string }> = [];
    let lastMonth = -1;
    let lastMonthCol = -10;

    for (let w = 0; w < weeks; w++) {
      const col: Array<HeatmapDayItem & { isFuture: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(gridStart.getTime() + (w * 7 + d) * 86_400_000);
        const iso = cur.toISOString().slice(0, 10);
        const isFuture = cur.getTime() > endUtc.getTime();
        if (d === 0) {
          const m = cur.getUTCMonth();
          if (m !== lastMonth) {
            if (months.length > 0 && w - lastMonthCol < 3) {
              months[months.length - 1] = { colIndex: w, label: MONTHS[m]! };
              lastMonthCol = w;
            } else {
              months.push({ colIndex: w, label: MONTHS[m]! });
              lastMonthCol = w;
            }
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
  }, [days, weeks, referenceDateKey]);

  return (
    <div className="w-full overflow-x-auto">
      <div className="inline-flex flex-col gap-1.5 min-w-max">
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
                      className={cn(
                        'h-[11px] w-[11px] rounded-[2.5px] transition-transform',
                        cell.isFuture ? 'cursor-default' : 'cursor-pointer hover:scale-125',
                        isSelected ? 'ring-2 ring-[#161B22] ring-offset-1' : '',
                      )}
                      style={{ backgroundColor: bg }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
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
      <div className="flex items-end gap-2 border-b border-[#EEF1F4] pb-2" style={{ height }}>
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
                style={{ height: `${pct}%`, backgroundColor: barColor }}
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
        <div
          className={`absolute h-[2px] bg-[#E5E8EB] ${
            compact ? 'left-4 right-4 top-2.5' : 'left-6 right-6 top-3'
          }`}
        />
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
                  className={cn(
                    'flex items-center justify-center rounded-full border-2 transition-colors',
                    compact ? 'h-5 w-5' : 'h-6 w-6',
                    reached
                      ? 'border-[#4F9A66] bg-[#4F9A66] text-white'
                      : isNext
                        ? 'border-[#4F9A66] bg-white ring-4 ring-[#EAF5ED]'
                        : 'border-[#D0D7DE] bg-white',
                  )}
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
