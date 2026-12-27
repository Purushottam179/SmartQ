import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  variant?: 'default' | 'navy';
  badge?: React.ReactNode;
  footer?: React.ReactNode;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  icon: Icon,
  delta,
  deltaTone = 'neutral',
  variant = 'default',
  badge,
  footer,
}) => {
  const isNavy = variant === 'navy';

  const deltaStyle = isNavy
    ? 'bg-white/10 text-sky-300 border-white/10'
    : deltaTone === 'positive'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
      : deltaTone === 'negative'
        ? 'bg-rose-50 text-rose-700 border-rose-200/80'
        : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border p-5 transition-all duration-200 ${
        isNavy
          ? 'border-navy-700 bg-gradient-to-br from-navy-900 via-navy-850 to-navy-800 text-white shadow-card hover:shadow-card-hover'
          : 'border-slate-200/90 bg-white text-slate-900 shadow-card hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-card-hover'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={`text-xs font-semibold uppercase tracking-wider ${
              isNavy ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            {title}
          </p>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span className="font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-[26px]">
              {value}
            </span>
            {delta && (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${deltaStyle}`}
              >
                {delta}
              </span>
            )}
          </div>
        </div>

        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${
            isNavy
              ? 'bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/25'
              : 'bg-navy-900/5 text-navy-800 ring-1 ring-navy-900/10'
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>

      {(subtitle || badge) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {subtitle && (
            <p className={`text-xs ${isNavy ? 'text-slate-300' : 'text-slate-500'}`}>{subtitle}</p>
          )}
          {badge}
        </div>
      )}

      {footer && (
        <div className={`mt-3 border-t pt-3 ${isNavy ? 'border-white/10' : 'border-slate-100'}`}>
          {footer}
        </div>
      )}
    </div>
  );
};
