import React from 'react';
import { CongestionLevel, CounterStatus, PriorityLevel, TokenStatus } from '../../types';

interface StatusBadgeProps {
  label: string;
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'sky' | 'navy';
  pulse?: boolean;
  size?: 'sm' | 'md';
}

const TONE_CLASSES: Record<NonNullable<StatusBadgeProps['tone']>, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  amber: 'bg-amber-50 text-amber-700 border-amber-200/80',
  rose: 'bg-rose-50 text-rose-700 border-rose-200/80',
  sky: 'bg-sky-50 text-sky-700 border-sky-200/80',
  navy: 'bg-navy-900 text-white border-navy-800',
};

const DOT_CLASSES: Record<NonNullable<StatusBadgeProps['tone']>, string> = {
  neutral: 'bg-slate-400',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  sky: 'bg-sky-500',
  navy: 'bg-sky-400',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = 'neutral',
  pulse = false,
  size = 'sm',
}) => {
  const padding = size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold tracking-tight ${padding} ${TONE_CLASSES[tone]}`}
    >
      <span className="relative flex h-1.5 w-1.5">
        {pulse && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${DOT_CLASSES[tone]}`}
          />
        )}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${DOT_CLASSES[tone]}`} />
      </span>
      {label}
    </span>
  );
};

export function getPriorityTone(priority: PriorityLevel): StatusBadgeProps['tone'] {
  if (priority === 'emergency') return 'rose';
  if (priority === 'priority') return 'amber';
  return 'neutral';
}

export function getTokenStatusTone(status: TokenStatus): StatusBadgeProps['tone'] {
  switch (status) {
    case 'Serving':
      return 'emerald';
    case 'Called':
      return 'sky';
    case 'Waiting':
      return 'amber';
    case 'Completed':
      return 'neutral';
    case 'Skipped':
      return 'rose';
    case 'Cancelled':
      return 'rose';
    default:
      return 'neutral';
  }
}

export function getCounterStatusTone(status: CounterStatus): StatusBadgeProps['tone'] {
  if (status === 'online') return 'emerald';
  if (status === 'paused') return 'amber';
  return 'rose';
}

export function getCongestionTone(level: CongestionLevel): StatusBadgeProps['tone'] {
  if (level === 'Critical' || level === 'High') return 'rose';
  if (level === 'Medium') return 'amber';
  return 'emerald';
}
