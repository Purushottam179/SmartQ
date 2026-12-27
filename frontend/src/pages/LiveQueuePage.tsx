import React, { useMemo, useState } from 'react';
import {
  Activity,
  BellRing,
  CheckCircle2,
  Filter,
  Radar,
  RotateCcw,
  Search,
  SkipForward,
  UserCheck,
  X,
} from 'lucide-react';
import { StatusBadge, getCongestionTone, getTokenStatusTone } from '../components/common/StatusBadge';
import { ActiveQueueTable } from '../components/queue/ActiveQueueTable';
import { useSmartQ } from '../context/SmartQContext';
import { TokenStatus } from '../types';
import { formatMinutes, getCongestionMeta } from '../utils/formatters';

export const LiveQueuePage: React.FC = () => {
  const {
    currentUser,
    activeVenue,
    counters,
    tokens,
    serviceQueues,
    metrics,
    latestAnnouncement,
    dismissAnnouncement,
    callNextToken,
    callNextInCategory,
    recallToken,
    completeToken,
    skipToken,
    updateTokenPriority,
    updateTokenStatus,
    setActiveTab,
  } = useSmartQ();

  const canManageAll =
    currentUser?.role === 'super_admin' || currentUser?.role === 'queue_manager';
  const assignedCounterId = currentUser?.assignedCounterId ?? null;

  const [searchQuery, setSearchQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | TokenStatus | 'ALL'>('ACTIVE');

  const filteredTokens = useMemo(() => {
    return tokens.filter((t) => {
      const matchesSearch =
        !searchQuery.trim() ||
        t.tokenNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.visitorName.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesService = serviceFilter === 'ALL' || t.serviceType === serviceFilter;

      const matchesStatus =
        statusFilter === 'ALL'
          ? true
          : statusFilter === 'ACTIVE'
            ? t.status === 'Waiting' || t.status === 'Serving' || t.status === 'Called'
            : t.status === statusFilter;

      return matchesSearch && matchesService && matchesStatus;
    });
  }, [tokens, searchQuery, serviceFilter, statusFilter]);

  const congestionMeta = getCongestionMeta(metrics.congestionLevel);
  const onlineCounters = counters.filter((c) => c.status === 'online');

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Live WebSocket Call Announcement Banner */}
      {latestAnnouncement && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-300 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 px-5 py-3.5 text-white shadow-lg animate-fade-in-up">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
              <BellRing className="h-4 w-4 animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  {latestAnnouncement.eventType === 'recalled'
                    ? `Recalled ×${latestAnnouncement.recallCount}`
                    : 'Now Calling'}
                </span>
                <span className="font-mono text-base font-extrabold text-white">
                  {latestAnnouncement.tokenNumber} → {latestAnnouncement.counterCode}
                </span>
              </div>
              <p className="text-xs text-slate-300">
                {latestAnnouncement.visitorName} • {latestAnnouncement.serviceCategory}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissAnnouncement}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            aria-label="Dismiss call banner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Separate Service Category Queues Board */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-navy-900">
              Separate Service Category Queues
            </h2>
            <p className="text-xs text-slate-500">
              Independent priority-ordered queues synchronized in real time via WebSockets
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('display-board')}
            className="text-xs font-semibold text-sky-700 hover:text-sky-800"
          >
            Open Public TV Display →
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {serviceQueues.map((q) => {
            const activeTok = q.currentlyServing[0] ?? null;
            return (
              <div
                key={q.serviceCode}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[11px] font-bold text-sky-700">
                        {q.serviceCode}
                      </span>
                      <h3 className="truncate text-xs font-bold text-navy-900">
                        {q.serviceCategory}
                      </h3>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-navy-900 tabular-nums">
                      {q.waitingCount} wait
                    </span>
                  </div>

                  {/* Currently Serving / Called in this Category */}
                  <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
                      <span>Now Active</span>
                      <span>Est. {formatMinutes(q.averageWaitMin)}</span>
                    </div>
                    {activeTok ? (
                      <div className="mt-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-base font-extrabold text-navy-900">
                            {activeTok.tokenNumber}
                          </span>
                          <StatusBadge
                            label={activeTok.status}
                            tone={getTokenStatusTone(activeTok.status)}
                            pulse
                          />
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {activeTok.counterCode ?? 'Desk'} • {activeTok.visitorName}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(canManageAll ||
                            (assignedCounterId !== null &&
                              activeTok.counterId === assignedCounterId)) && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  void recallToken(activeTok.tokenNumber);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-800 hover:bg-sky-100"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                Recall
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void completeToken(activeTok.tokenNumber);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-2.5 w-2.5" />
                                Done
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void skipToken(activeTok.tokenNumber);
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-100"
                              >
                                <SkipForward className="h-2.5 w-2.5" />
                                Skip
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-slate-400">No active call</p>
                    )}
                  </div>

                  {/* Next in Queue inside this Category */}
                  <div className="mt-3 space-y-1.5">
                    {q.waitingTokens.slice(0, 3).map((wt) => (
                      <div
                        key={wt.id}
                        className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-mono font-bold text-navy-900">
                          #{wt.queuePosition} {wt.tokenNumber}
                        </span>
                        <span className="font-mono text-slate-500">
                          ~{wt.predictedWaitMin}m
                        </span>
                      </div>
                    ))}
                    {q.waitingTokens.length === 0 && (
                      <p className="py-2 text-center text-[11px] text-slate-400">Queue empty</p>
                    )}
                  </div>
                </div>

                {canManageAll && (
                  <button
                    type="button"
                    disabled={q.waitingCount === 0}
                    onClick={() => {
                      void callNextInCategory(q.serviceCategory);
                    }}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-sky-300" />
                    Call Next {q.serviceCode}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Telemetry & Quick Counter Dispatch Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-sky-600" />
              <h2 className="text-sm font-bold text-navy-900">Physical Congestion Telemetry</h2>
            </div>
            <StatusBadge
              label={congestionMeta.label}
              tone={getCongestionTone(metrics.congestionLevel)}
              pulse={
                metrics.congestionLevel === 'High' ||
                metrics.congestionLevel === 'Critical'
              }
            />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Waiting Queue</p>
              <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                {metrics.waitingVisitors}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">IR Occupancy</p>
              <p className="mt-1 font-mono text-xl font-bold text-navy-900 tabular-nums">
                {metrics.netPhysicalOccupancy}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">Peak Lane</p>
              <p className="mt-1 font-mono text-xl font-bold text-sky-700 tabular-nums">
                {metrics.peakDensityPct}%
              </p>
            </div>
          </div>
        </div>

        {/* Fast Counter Dispatch Strip */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-navy-900">Counter Desk Dispatch</h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('counters')}
              className="text-xs font-semibold text-sky-700 hover:text-sky-800"
            >
              Manage all counters →
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {onlineCounters.map((counter) => {
              const canOperate =
                canManageAll ||
                (assignedCounterId !== null && counter.id === assignedCounterId);
              return (
                <div
                  key={counter.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-navy-900">{counter.code}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {counter.currentTokenNumber
                        ? `Active: ${counter.currentTokenNumber}`
                        : 'Idle / Ready'}
                    </p>
                  </div>
                  {canOperate ? (
                    counter.currentTokenNumber ? (
                      <button
                        type="button"
                        onClick={() => {
                          void completeToken(counter.currentTokenNumber as string);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Done
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          void callNextToken(counter.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-navy-800"
                      >
                        <UserCheck className="h-3 w-3 text-sky-300" />
                        Next
                      </button>
                    )
                  ) : (
                    <span className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                      Read Only
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by token code or visitor name..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="bg-transparent text-navy-900 outline-none"
            >
              <option value="ALL">All Categories</option>
              {activeVenue.services.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ACTIVE' | TokenStatus | 'ALL')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900 outline-none"
          >
            <option value="ACTIVE">Active Queue (Waiting + Called + Serving)</option>
            <option value="Waiting">Waiting Only</option>
            <option value="Called">Called Only</option>
            <option value="Serving">Serving Only</option>
            <option value="Completed">Completed</option>
            <option value="Skipped">Skipped</option>
            <option value="Cancelled">Cancelled</option>
            <option value="ALL">All Tokens Today</option>
          </select>
        </div>
      </div>

      {/* Live Queue Table */}
      <ActiveQueueTable
        tokens={filteredTokens}
        emptyActionLabel={
          searchQuery || serviceFilter !== 'ALL' || statusFilter !== 'ACTIVE'
            ? 'Clear Search & Filters'
            : undefined
        }
        onEmptyAction={() => {
          setSearchQuery('');
          setServiceFilter('ALL');
          setStatusFilter('ACTIVE');
        }}
        onSkipToken={
          canManageAll
            ? (tokId) => {
                void skipToken(tokId);
              }
            : undefined
        }
        onRecallToken={
          canManageAll
            ? (tokId) => {
                void recallToken(tokId);
              }
            : undefined
        }
        onUpgradePriority={
          canManageAll
            ? (tokId, p) => {
                void updateTokenPriority(tokId, p);
              }
            : undefined
        }
        onChangeStatus={
          canManageAll
            ? (tokId, st) => {
                void updateTokenStatus(tokId, st);
              }
            : undefined
        }
      />
    </div>
  );
};
