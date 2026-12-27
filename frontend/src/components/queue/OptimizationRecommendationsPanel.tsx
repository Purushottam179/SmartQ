import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Gauge,
  PauseCircle,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ApplyRecommendationInput,
  OptimizationRecommendation,
  OptimizationReportData,
} from '../../types';
import { StatusBadge, getCongestionTone, getPriorityTone } from '../common/StatusBadge';

interface OptimizationRecommendationsPanelProps {
  report: OptimizationReportData;
  applyingRecommendationId: string | null;
  onConfirmAction: (
    recommendationId: string,
    payload: ApplyRecommendationInput
  ) => Promise<void>;
}

const ACTION_LABEL: Record<OptimizationRecommendation['actionType'], string> = {
  activate_counter: 'Counter Activation',
  assign_compatible_token: 'Compatible Dispatch',
  prioritize_long_wait: 'SLA Escalation',
  rebalance_notice: 'Capacity Advisory',
};

function utilizationBarColor(pct: number, isCongested: boolean): string {
  if (isCongested || pct >= 85) return 'bg-rose-500';
  if (pct >= 65) return 'bg-amber-500';
  if (pct >= 30) return 'bg-sky-500';
  return 'bg-emerald-500';
}

export const OptimizationRecommendationsPanel: React.FC<
  OptimizationRecommendationsPanelProps
> = ({ report, applyingRecommendationId, onConfirmAction }) => {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const visibleRecommendations = useMemo(
    () => report.recommendations.filter((rec) => !dismissedIds.includes(rec.id)),
    [report.recommendations, dismissedIds]
  );

  const handleDismiss = (id: string) => {
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  return (
    <section
      aria-label="Intelligent Queue Optimization Engine"
      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-sky-300">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-navy-900">
                Intelligent Queue Optimization &amp; Recommendations
              </h3>
              <StatusBadge
                label={`Congestion: ${report.congestionLevel}`}
                tone={getCongestionTone(report.congestionLevel)}
                pulse={
                  report.congestionLevel === 'High' ||
                  report.congestionLevel === 'Critical'
                }
              />
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                <UserCheck className="h-3 w-3 text-sky-600" />
                Admin Confirmation Required
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Service-compatible routing analysis, counter utilization monitoring, and SLA
              wait-time escalation. Queue assignments never auto-apply without confirmation.
            </p>
          </div>
        </div>

        {/* Top KPI Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Avg Utilization
            </p>
            <p className="font-mono text-sm font-bold text-navy-900 tabular-nums">
              {report.overallUtilizationPct.toFixed(1)}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Congested
            </p>
            <p
              className={`font-mono text-sm font-bold tabular-nums ${
                report.congestedCountersCount > 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {report.congestedCountersCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Inactive Desks
            </p>
            <p
              className={`font-mono text-sm font-bold tabular-nums ${
                report.inactiveCountersCount > 0 ? 'text-amber-600' : 'text-slate-700'
              }`}
            >
              {report.inactiveCountersCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Long-Wait Alerts
            </p>
            <p
              className={`font-mono text-sm font-bold tabular-nums ${
                report.longWaitingTokens.length > 0 ? 'text-rose-600' : 'text-slate-700'
              }`}
            >
              {report.longWaitingTokens.length}
            </p>
          </div>
        </div>
      </div>

      {/* Actionable Recommendations Feed */}
      <div className="mt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            Actionable Recommendations ({visibleRecommendations.length})
          </div>
          {dismissedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setDismissedIds([])}
              className="text-[11px] font-semibold text-sky-700 hover:text-sky-800"
            >
              Restore dismissed ({dismissedIds.length})
            </button>
          )}
        </div>

        {visibleRecommendations.length === 0 ? (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-800">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                Queue flow is balanced across active counters. No immediate operator action
                required.
              </span>
            </div>
            <span className="font-mono text-[11px] font-semibold">
              Score {report.congestionScore}/100
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {visibleRecommendations.map((rec) => {
              const isApplying = applyingRecommendationId === rec.id;
              const canApply =
                rec.actionType !== 'rebalance_notice' &&
                (Boolean(rec.targetCounterId) || Boolean(rec.targetTokenId));

              return (
                <div
                  key={rec.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 transition hover:border-slate-300"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          label={rec.severity}
                          tone={getCongestionTone(rec.severity)}
                          pulse={
                            rec.severity === 'High' || rec.severity === 'Critical'
                          }
                        />
                        <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 ring-1 ring-slate-200">
                          {ACTION_LABEL[rec.actionType]}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDismiss(rec.id)}
                        title="Dismiss recommendation"
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <p className="mt-2 text-xs font-bold text-navy-900">{rec.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {rec.message}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                    <span className="font-mono text-[11px] text-slate-500">
                      {rec.targetCounterCode ? `Counter ${rec.targetCounterCode}` : 'Queue SLA'}
                      {rec.serviceCode ? ` • ${rec.serviceCode}` : ''}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDismiss(rec.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Ignore
                      </button>
                      {canApply && (
                        <button
                          type="button"
                          disabled={applyingRecommendationId !== null}
                          onClick={() =>
                            void onConfirmAction(rec.id, {
                              actionType: rec.actionType,
                              targetCounterId: rec.targetCounterId,
                              targetTokenId: rec.targetTokenId,
                              serviceCode: rec.serviceCode,
                              callNextAfterActivate:
                                rec.actionType === 'activate_counter',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isApplying ? 'Applying...' : 'Confirm & Apply'}
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Counter Utilization, Compatible Distribution Preview, and Long Wait Alerts */}
      <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Counter Utilization & Inactive Detection */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <Gauge className="h-3.5 w-3.5 text-sky-600" />
              Counter Utilization &amp; Health
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {report.onlineCounters}/{report.totalCounters} online
            </span>
          </div>

          <div className="space-y-2.5">
            {report.counterMetrics.map((c) => (
              <div
                key={c.counterId}
                className="rounded-lg border border-slate-200/80 bg-white p-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-navy-900 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
                      {c.counterCode}
                    </span>
                    <span className="text-xs font-semibold text-navy-900">
                      {c.counterName}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {c.isCongested && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                        <AlertOctagon className="h-2.5 w-2.5" />
                        Congested
                      </span>
                    )}
                    {c.isInactive && (
                      <span
                        title={c.inactiveReason ?? 'Inactive counter'}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700"
                      >
                        <PauseCircle className="h-2.5 w-2.5" />
                        {c.status === 'online' ? 'Idle' : c.status}
                      </span>
                    )}
                    <span className="font-mono text-xs font-bold text-navy-900 tabular-nums">
                      {c.utilizationPct.toFixed(0)}%
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${utilizationBarColor(
                      c.utilizationPct,
                      c.isCongested
                    )}`}
                    style={{ width: `${Math.min(100, Math.max(4, c.utilizationPct))}%` }}
                  />
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex flex-wrap items-center gap-1">
                    {c.serviceTypes.map((svc) => (
                      <span
                        key={svc}
                        className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600"
                      >
                        {svc}
                      </span>
                    ))}
                  </div>
                  <span>
                    {c.compatibleWaitingCount} compatible waiting • {c.servedToday} served
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Compatible Visitor Distribution Preview */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <Activity className="h-3.5 w-3.5 text-sky-600" />
              Compatible Distribution Preview
            </div>
            <span className="text-[11px] font-medium text-slate-500">Read-only plan</span>
          </div>

          {report.proposedDistributions.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
              No waiting visitors currently queued for compatible counter distribution.
            </p>
          ) : (
            <div className="space-y-2">
              {report.proposedDistributions.slice(0, 6).map((plan) => (
                <div
                  key={`${plan.tokenId}-${plan.recommendedCounterId}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-navy-900">
                        {plan.tokenId}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        {plan.serviceCode}
                      </span>
                      {plan.priority !== 'standard' && (
                        <StatusBadge
                          label={plan.priority}
                          tone={getPriorityTone(
                            plan.priority as 'emergency' | 'priority' | 'standard'
                          )}
                        />
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      #{plan.queuePosition} • {plan.visitorName}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span className="rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-700 ring-1 ring-sky-200">
                      {plan.recommendedCounterCode}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Unusually Long Waiting Time Alerts */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 xl:col-span-3">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <Clock className="h-3.5 w-3.5 text-rose-600" />
              Long-Wait SLA Alerts
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {report.longWaitingTokens.length} flagged
            </span>
          </div>

          {report.longWaitingTokens.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
              <ShieldAlert className="mx-auto mb-1.5 h-4 w-4 text-emerald-500" />
              All waiting visitors are within service SLA wait limits.
            </div>
          ) : (
            <div className="space-y-2">
              {report.longWaitingTokens.slice(0, 5).map((item) => (
                <div
                  key={item.tokenId}
                  className="rounded-lg border border-rose-200/80 bg-white p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-navy-900">
                      {item.tokenId}
                    </span>
                    <StatusBadge
                      label={item.severity}
                      tone={getCongestionTone(item.severity)}
                    />
                  </div>
                  <p className="mt-1 truncate text-[11px] font-medium text-slate-700">
                    {item.visitorName} ({item.serviceCode})
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-rose-700">
                    <span className="font-mono font-semibold">
                      +{item.excessMin.toFixed(1)}m over {item.slaTargetMin}m SLA
                    </span>
                    {item.priority === 'standard' && (
                      <button
                        type="button"
                        disabled={applyingRecommendationId !== null}
                        onClick={() =>
                          void onConfirmAction(`esc-${item.tokenId}`, {
                            actionType: 'prioritize_long_wait',
                            targetTokenId: item.tokenId,
                            serviceCode: item.serviceCode,
                          })
                        }
                        className="rounded bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 disabled:opacity-60"
                      >
                        Confirm Escalate
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
