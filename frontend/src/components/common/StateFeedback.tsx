import React from 'react';
import { AlertCircle, Inbox, LucideIcon, RefreshCw } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}) => (
  <div
    className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-center transition-colors ${
      compact ? 'px-5 py-8' : 'px-6 py-12'
    }`}
  >
    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
      <Icon className="h-6 w-6" />
    </div>
    <h3 className="mt-3 text-sm font-bold text-navy-900">{title}</h3>
    <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to load live data',
  message,
  retryLabel = 'Retry Connection',
  onRetry,
}) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-rose-950 shadow-sm"
  >
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
        <AlertCircle className="h-5 w-5" />
      </div>
      <div>
        <p className="text-xs font-extrabold uppercase tracking-wide text-rose-800">
          {title}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-rose-900">{message}</p>
      </div>
    </div>

    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-bold text-rose-800 shadow-sm transition hover:bg-rose-100"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        {retryLabel}
      </button>
    )}
  </div>
);
