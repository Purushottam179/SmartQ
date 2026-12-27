import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  MonitorCheck,
  Radio,
  Users,
  Volume2,
} from 'lucide-react';
import { CallAnnouncement, Counter, IoTNode, QueueToken, Venue } from '../../types';
import { formatClockTime, formatMinutes, getDomainLabel } from '../../utils/formatters';
import { buildAnnouncementText } from '../../utils/speechAnnouncer';

interface PublicDisplayBoardProps {
  venue: Venue;
  counters: Counter[];
  allTokens: QueueToken[];
  nodes: IoTNode[];
  announcement?: CallAnnouncement | null;
  wsConnected?: boolean;
  isFullScreen?: boolean;
  voiceEnabled?: boolean;
}

export const PublicDisplayBoard: React.FC<PublicDisplayBoardProps> = ({
  venue,
  counters,
  allTokens,
  nodes,
  announcement,
  wsConnected = false,
  isFullScreen = false,
  voiceEnabled = false,
}) => {
  const [clockNow, setClockNow] = useState<Date>(() => new Date());
  const [highlightActive, setHighlightActive] = useState<boolean>(false);

  // Live 1-second wall clock for lobby TV signage
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Visual highlight pulse whenever a new token is called or recalled
  useEffect(() => {
    if (!announcement) return;
    setHighlightActive(true);
    const timer = window.setTimeout(() => setHighlightActive(false), 9000);
    return () => window.clearTimeout(timer);
  }, [announcement?.id]);

  const activeCounters = useMemo(
    () => counters.filter((c) => c.status === 'online'),
    [counters]
  );

  // Currently serving / called tokens sorted with newest called/serving first
  const servingTokens = useMemo(
    () =>
      allTokens
        .filter((t) => t.status === 'Serving' || t.status === 'Called')
        .sort(
          (a, b) =>
            new Date(b.calledAt ?? b.issuedAt).getTime() -
            new Date(a.calledAt ?? a.issuedAt).getTime()
        ),
    [allTokens]
  );

  // Next 5 upcoming waiting tokens ordered by priority / queue position
  const nextFiveTokens = useMemo(
    () =>
      allTokens
        .filter((t) => t.status === 'Waiting')
        .sort((a, b) => {
          const posA = a.queuePosition > 0 ? a.queuePosition : 9999;
          const posB = b.queuePosition > 0 ? b.queuePosition : 9999;
          if (posA !== posB) return posA - posB;
          return new Date(a.issuedAt).getTime() - new Date(b.issuedAt).getTime();
        })
        .slice(0, 5),
    [allTokens]
  );

  // Recently completed tokens sorted most recently completed first
  const recentlyCompleted = useMemo(
    () =>
      allTokens
        .filter((t) => t.status === 'Completed')
        .sort(
          (a, b) =>
            new Date(b.completedAt ?? b.issuedAt).getTime() -
            new Date(a.completedAt ?? a.issuedAt).getTime()
        )
        .slice(0, 5),
    [allTokens]
  );

  const totalWaitingCount = useMemo(
    () => allTokens.filter((t) => t.status === 'Waiting').length,
    [allTokens]
  );

  const estimatedWaitMin = useMemo(() => {
    const waiting = allTokens.filter((t) => t.status === 'Waiting');
    if (waiting.length > 0) {
      const avg = waiting.reduce((sum, t) => sum + t.predictedWaitMin, 0) / waiting.length;
      return Number(avg.toFixed(1));
    }
    if (activeCounters.length > 0) {
      const avgHandle =
        activeCounters.reduce((sum, c) => sum + c.avgHandleMin, 0) / activeCounters.length;
      return Number(avgHandle.toFixed(1));
    }
    return venue.services[0]?.avgServiceMin ?? 5.0;
  }, [allTokens, activeCounters, venue.services]);

  const primaryServing = servingTokens[0] ?? null;
  const heroTokenNumber = announcement?.tokenNumber ?? primaryServing?.tokenNumber ?? null;
  const heroCounterCode =
    announcement?.counterCode ?? primaryServing?.counterCode ?? null;
  const heroServiceCategory =
    announcement?.serviceCategory ?? primaryServing?.serviceCategory ?? null;

  const avgDensity =
    nodes.length > 0
      ? Math.round(nodes.reduce((sum, n) => sum + n.queueDensityPct, 0) / nodes.length)
      : 0;

  return (
    <div
      className={`flex flex-col justify-between bg-gradient-to-br from-navy-950 via-navy-900 to-navy-850 text-white ${
        isFullScreen
          ? 'min-h-screen w-full p-6 sm:p-8 lg:p-10'
          : 'rounded-3xl border border-navy-700 p-6 shadow-2xl sm:p-8'
      }`}
    >
      {/* Top TV Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full bg-sky-500/20 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/30">
              <Radio className={`h-3.5 w-3.5 ${wsConnected ? 'animate-pulse text-emerald-300' : ''}`} />
              {wsConnected ? 'WebSocket Live Sync' : 'Queue Display Board'}
            </span>
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-200">
              {getDomainLabel(venue.domain)}
            </span>
            {voiceEnabled && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-400/25">
                <Volume2 className="h-3.5 w-3.5" />
                Voice Active
              </span>
            )}
          </div>

          <h1 className="mt-2.5 truncate text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            {venue.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-300">{venue.location}</p>
        </div>

        {/* Wall Clock & Waiting / Wait-Time Summary KPIs */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-center">
            <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <Users className="h-3.5 w-3.5 text-sky-300" />
              Total Waiting
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-white tabular-nums sm:text-4xl">
              {totalWaitingCount}
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-center">
            <p className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <Clock className="h-3.5 w-3.5 text-emerald-300" />
              Est. Wait Time
            </p>
            <p className="mt-1 font-mono text-3xl font-extrabold text-emerald-300 tabular-nums sm:text-4xl">
              {formatMinutes(estimatedWaitMin)}
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.06] px-5 py-3 text-right">
            <p className="font-mono text-2xl font-bold tracking-tight text-sky-300 tabular-nums sm:text-3xl">
              {clockNow.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-300">
              {clockNow.toLocaleDateString([], {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}{' '}
              • {avgDensity}% Zone Load
            </p>
          </div>
        </div>
      </header>

      {/* Highlighted Call Spotlight Banner (Pulses when a new token is called or recalled) */}
      <section className="mt-6">
        <div
          className={`relative overflow-hidden rounded-3xl border px-6 py-6 transition-all duration-500 sm:px-8 sm:py-7 ${
            highlightActive && heroTokenNumber
              ? 'border-sky-300 bg-gradient-to-r from-sky-500/30 via-blue-600/25 to-navy-800 ring-4 ring-sky-400/50 shadow-2xl shadow-sky-500/25'
              : 'border-white/15 bg-white/[0.05]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-widest ${
                    highlightActive
                      ? 'bg-sky-400 text-navy-950'
                      : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
                  }`}
                >
                  <BellRing className={`h-4 w-4 ${highlightActive ? 'animate-bounce' : ''}`} />
                  {announcement?.eventType === 'recalled'
                    ? `Now Recalling (×${announcement.recallCount})`
                    : highlightActive
                      ? 'New Token Called'
                      : 'Currently Serving Token'}
                </span>
                {heroServiceCategory && (
                  <span className="text-sm font-semibold text-sky-200">{heroServiceCategory}</span>
                )}
              </div>

              {heroTokenNumber ? (
                <div className="mt-3 flex flex-wrap items-baseline gap-4 sm:gap-8">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                      Token Number
                    </p>
                    <p className="font-mono text-5xl font-black tracking-tight text-white sm:text-7xl">
                      {heroTokenNumber}
                    </p>
                  </div>

                  <span className="hidden text-4xl font-light text-sky-400 sm:inline">→</span>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                      Proceed To Counter
                    </p>
                    <p className="font-mono text-4xl font-black tracking-tight text-sky-300 sm:text-6xl">
                      {heroCounterCode ?? 'Desk'}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-2xl font-bold text-slate-300 sm:text-3xl">
                  All counters are ready — please check in at the kiosk.
                </p>
              )}
            </div>

            {heroTokenNumber && heroCounterCode && (
              <div className="rounded-2xl border border-white/15 bg-navy-950/60 px-5 py-4 text-left sm:max-w-xs">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  Voice / Display Prompt
                </p>
                <p className="mt-1 text-sm font-medium leading-relaxed text-slate-100">
                  “{buildAnnouncementText(heroTokenNumber, heroCounterCode, announcement?.eventType === 'recalled')}”
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main 3-Column TV Grid: Active Counters | Next 5 Upcoming | Recently Completed */}
      <div className="mt-6 grid flex-1 grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Column 1: Active Counters & Serving Tokens */}
        <div className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-sky-300">
              <MonitorCheck className="h-4 w-4" />
              Active Service Counters
            </div>
            <span className="font-mono text-xs font-bold text-emerald-300">
              {activeCounters.length} Online
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {activeCounters.length > 0 ? (
              activeCounters.map((counter) => {
                const isHighlighted =
                  highlightActive &&
                  counter.currentTokenNumber &&
                  counter.currentTokenNumber === heroTokenNumber;

                return (
                  <div
                    key={counter.id}
                    className={`flex items-center justify-between rounded-2xl border px-5 py-4 transition-all ${
                      isHighlighted
                        ? 'border-sky-300 bg-sky-500/20 ring-2 ring-sky-400/60'
                        : 'border-white/10 bg-white/[0.05]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="inline-block rounded-lg bg-white/10 px-2.5 py-1 font-mono text-xs font-bold text-sky-200">
                        Counter {counter.code}
                      </span>
                      <p className="mt-1.5 truncate text-sm font-semibold text-slate-200">
                        {counter.name}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Serving
                      </p>
                      <p
                        className={`font-mono text-3xl font-extrabold tracking-tight ${
                          counter.currentTokenNumber ? 'text-white' : 'text-slate-500'
                        }`}
                      >
                        {counter.currentTokenNumber ?? 'Open'}
                      </p>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-sm text-slate-400">
                No counters currently online.
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Next 5 Upcoming Tokens */}
        <div className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-4">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-300">
              <Clock className="h-4 w-4" />
              Next 5 Upcoming Tokens
            </div>
            <span className="font-mono text-xs text-slate-400">In Queue</span>
          </div>

          <div className="space-y-3">
            {nextFiveTokens.length > 0 ? (
              nextFiveTokens.map((tok, index) => (
                <div
                  key={tok.id}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-3.5"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 font-mono text-sm font-extrabold text-sky-300 ring-1 ring-sky-400/25">
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-mono text-2xl font-extrabold tracking-tight text-white">
                        {tok.tokenNumber}
                      </p>
                      <p className="truncate text-xs text-slate-300">{tok.serviceCategory}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="inline-block rounded-lg bg-sky-500/15 px-3 py-1 font-mono text-xs font-bold text-sky-200">
                      ~{formatMinutes(tok.predictedWaitMin)}
                    </span>
                    {tok.priority !== 'standard' && (
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {tok.priority}
                      </p>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">
                No waiting tokens right now.
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Recently Completed Tokens */}
        <div className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-3">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Recently Completed
            </div>
            <span className="font-mono text-xs text-slate-400">Last {recentlyCompleted.length}</span>
          </div>

          <div className="space-y-3">
            {recentlyCompleted.length > 0 ? (
              recentlyCompleted.map((tok) => (
                <div
                  key={tok.id}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-lg font-bold text-slate-100">
                      {tok.tokenNumber}
                    </p>
                    <p className="truncate text-[11px] text-slate-400">
                      {tok.serviceCategory}
                      {tok.counterCode ? ` • ${tok.counterCode}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold text-emerald-300">
                    {formatClockTime(tok.completedAt ?? tok.issuedAt)}
                  </span>
                </div>
              ))
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">
                No completed tokens yet today.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Notice */}
      <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs text-slate-400">
        <span>SmartQ Public Queue Display • Synchronized automatically over WebSockets</span>
        <span>Please have your token number and required documents ready when called.</span>
      </footer>
    </div>
  );
};
