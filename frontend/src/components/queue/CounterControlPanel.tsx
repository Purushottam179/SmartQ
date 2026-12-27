import React, { useState } from 'react';
import {
  ArrowRightLeft,
  BellRing,
  CheckCircle2,
  Pause,
  Play,
  PowerOff,
  RotateCcw,
  SkipForward,
  UserCheck,
} from 'lucide-react';
import { Counter, CounterStatus, QueueToken, ServiceConfig, TokenStatus } from '../../types';
import { StatusBadge, getCounterStatusTone, getTokenStatusTone } from '../common/StatusBadge';

interface CounterControlPanelProps {
  counter: Counter;
  activeToken: QueueToken | null;
  waitingEligibleCount: number;
  services: ServiceConfig[];
  onCallNext: (counterId: string, serviceCategory?: string) => void;
  onRecall: (counterId: string) => void;
  onComplete: (counterId: string) => void;
  onSkip: (counterId: string) => void;
  onUpdateTokenStatus?: (tokenIdentifier: string, status: TokenStatus) => void;
  onToggleStatus: (counterId: string, status: CounterStatus) => void;
  onTransferStage?: (tokenId: string, nextService: string) => void;
}

export const CounterControlPanel: React.FC<CounterControlPanelProps> = ({
  counter,
  activeToken,
  waitingEligibleCount,
  services,
  onCallNext,
  onRecall,
  onComplete,
  onSkip,
  onUpdateTokenStatus,
  onToggleStatus,
  onTransferStage,
}) => {
  const [selectedService, setSelectedService] = useState<string>('ANY');
  const transferTargets = services.filter((s) => !counter.serviceTypes.includes(s.code));
  const hasActiveToken = Boolean(counter.currentTokenNumber);

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition-all hover:border-slate-300 hover:shadow-card-hover">
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-900 font-mono text-sm font-bold text-white">
              {counter.operatorInitials}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-navy-900">{counter.code}</span>
                <span className="text-xs text-slate-400">•</span>
                <span className="text-xs font-semibold text-slate-600">{counter.name}</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{counter.operatorName}</p>
            </div>
          </div>

          <StatusBadge
            label={counter.status.toUpperCase()}
            tone={getCounterStatusTone(counter.status)}
            pulse={counter.status === 'online'}
          />
        </div>

        {/* Supported Services */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {counter.serviceTypes.map((svc) => (
            <span
              key={svc}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700"
            >
              {svc}
            </span>
          ))}
        </div>

        {/* Active Ticket Box */}
        <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/75 p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <span>Active Session</span>
            <span className="font-mono text-slate-600">{waitingEligibleCount} waiting</span>
          </div>

          {counter.currentTokenNumber ? (
            <div className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-2xl font-extrabold tracking-tight text-navy-900">
                  {counter.currentTokenNumber}
                </span>
                <StatusBadge
                  label={activeToken?.status ?? 'Serving'}
                  tone={getTokenStatusTone(activeToken?.status ?? 'Serving')}
                  pulse
                />
              </div>
              {activeToken && (
                <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                  <span className="truncate font-medium text-slate-700">
                    {activeToken.visitorName} ({activeToken.serviceCategory})
                  </span>
                  {activeToken.recallCount > 0 && (
                    <span className="ml-2 shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                      Recall ×{activeToken.recallCount}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-between text-slate-400">
              <span className="font-mono text-lg font-semibold">Idle</span>
              <span className="text-xs">Ready for next call</span>
            </div>
          )}
        </div>

        {/* Performance Metrics */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 px-2 py-2">
            <p className="text-[10px] font-semibold uppercase text-slate-500">Served</p>
            <p className="font-mono text-sm font-bold text-navy-900 tabular-nums">
              {counter.servedToday}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 px-2 py-2">
            <p className="text-[10px] font-semibold uppercase text-slate-500">Avg Time</p>
            <p className="font-mono text-sm font-bold text-navy-900 tabular-nums">
              {counter.avgHandleMin}m
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 px-2 py-2">
            <p className="text-[10px] font-semibold uppercase text-slate-500">Efficiency</p>
            <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
              {counter.efficiencyPct}%
            </p>
          </div>
        </div>
      </div>

      {/* Conflict-Safe Controls */}
      <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
        {!hasActiveToken ? (
          <div className="flex flex-col gap-2">
            {counter.serviceTypes.length > 1 && (
              <select
                value={selectedService}
                onChange={(e) => setSelectedService(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900 outline-none"
              >
                <option value="ANY">Any Supported Queue ({counter.serviceTypes.join(', ')})</option>
                {counter.serviceTypes.map((code) => {
                  const svc = services.find((s) => s.code === code);
                  return (
                    <option key={code} value={svc?.name ?? code}>
                      Queue: {svc?.name ?? code}
                    </option>
                  );
                })}
              </select>
            )}
            <button
              type="button"
              disabled={counter.status !== 'online'}
              onClick={() =>
                onCallNext(
                  counter.id,
                  selectedService === 'ANY' ? undefined : selectedService
                )
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              <UserCheck className="h-3.5 w-3.5 text-sky-300" />
              Call Next Token
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onRecall(counter.id)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800 transition hover:bg-sky-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Recall
            </button>

            {activeToken?.status === 'Called' && onUpdateTokenStatus ? (
              <button
                type="button"
                onClick={() => onUpdateTokenStatus(activeToken.tokenNumber, 'Serving')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800"
              >
                <BellRing className="h-3.5 w-3.5 text-sky-300" />
                Start Serving
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onComplete(counter.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complete
              </button>
            )}

            {activeToken?.status === 'Called' && (
              <button
                type="button"
                onClick={() => onComplete(counter.id)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Complete
              </button>
            )}

            <button
              type="button"
              onClick={() => onSkip(counter.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 ${
                activeToken?.status === 'Called' ? '' : 'col-span-2'
              }`}
            >
              <SkipForward className="h-3.5 w-3.5" />
              Skip Token
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          {counter.currentTokenNumber && onTransferStage && transferTargets.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                onTransferStage(counter.currentTokenNumber as string, transferTargets[0].code)
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <ArrowRightLeft className="h-3 w-3 text-sky-600" />
              Transfer → {transferTargets[0].code}
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              {hasActiveToken ? 'Complete or skip before next call' : 'Desk ready'}
            </span>
          )}

          <div className="flex items-center gap-1">
            {counter.status !== 'online' ? (
              <button
                type="button"
                onClick={() => onToggleStatus(counter.id, 'online')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <Play className="h-3 w-3" />
                Go Online
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onToggleStatus(counter.id, 'paused')}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
                >
                  <Pause className="h-3 w-3" />
                  Pause
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStatus(counter.id, 'offline')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                  title="Close Counter"
                >
                  <PowerOff className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
