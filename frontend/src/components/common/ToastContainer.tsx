import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useSmartQ } from '../../context/SmartQContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useSmartQ();

  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:bottom-5 sm:right-5 sm:w-full"
    >
      {toasts.map((toast) => {
        const meta =
          toast.variant === 'error'
            ? {
                icon: <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />,
                border: 'border-rose-200 border-l-4 border-l-rose-500',
              }
            : toast.variant === 'warning'
              ? {
                  icon: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />,
                  border: 'border-amber-200 border-l-4 border-l-amber-500',
                }
              : toast.variant === 'info'
                ? {
                    icon: <Info className="h-4 w-4 shrink-0 text-sky-600" />,
                    border: 'border-sky-200 border-l-4 border-l-sky-500',
                  }
                : {
                    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />,
                    border: 'border-emerald-200 border-l-4 border-l-emerald-500',
                  };

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border bg-white/95 p-3.5 shadow-xl backdrop-blur-md transition-all animate-fade-in-up ${meta.border}`}
          >
            <div className="mt-0.5">{meta.icon}</div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-navy-900">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-snug text-slate-600">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded-lg p-1 text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
