import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BellRing,
  Bot,
  Clock,
  Flame,
  Gauge,
  Loader2,
  MapPin,
  MonitorCheck,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { FootfallHourlyChart } from '../components/charts/FootfallHourlyChart';
import { WaitTimeTrendChart } from '../components/charts/WaitTimeTrendChart';
import { ChartSkeleton, DashboardSkeleton } from '../components/common/Skeleton';
import { EmptyState } from '../components/common/StateFeedback';
import { StatCard } from '../components/common/StatCard';
import { StatusBadge, getCongestionTone } from '../components/common/StatusBadge';
import { OccupancyMeter } from '../components/iot/OccupancyMeter';
import { ActiveQueueTable } from '../components/queue/ActiveQueueTable';
import { OptimizationRecommendationsPanel } from '../components/queue/OptimizationRecommendationsPanel';
import { useSmartQ } from '../context/SmartQContext';
import { aiService } from '../services/aiService';
import { analyticsService } from '../services/analyticsService';
import { canRoleAccessTab } from '../services/authService';
import { AIChatResponse, AnalyticsDashboardData, VenueAnalytics } from '../types';
import { formatMinutes, getCongestionMeta, getDomainLabel } from '../utils/formatters';

export const DashboardPage: React.FC = () => {
  const {
    currentUser,
    activeVenue,
    counters,
    tokens,
    serviceQueues,
    iotNodes,
    simulatorStatus,
    mlPrediction,
    mlStatus,
    optimizationReport,
    applyingRecommendationId,
    applyOptimizationAction,
    analytics,
    metrics,
    latestAnnouncement,
    dismissAnnouncement,
    settings,
    setActiveTab,
    backendConnected,
    venueLoading,
    triggerCrowdSurge,
    normalizeSensors,
  } = useSmartQ();

  const [todayAnalytics, setTodayAnalytics] = useState<AnalyticsDashboardData | null>(null);
  const [loadingTodayAnalytics, setLoadingTodayAnalytics] = useState<boolean>(false);
  const [aiBriefing, setAiBriefing] = useState<AIChatResponse | null>(null);
  const [aiBriefingLoading, setAiBriefingLoading] = useState<boolean>(false);

  useEffect(() => {
    if (
      !backendConnected ||
      (currentUser?.role !== 'super_admin' && currentUser?.role !== 'queue_manager')
    ) {
      setTodayAnalytics(null);
      setLoadingTodayAnalytics(false);
      return;
    }

    let cancelled = false;
    setLoadingTodayAnalytics(true);
    void analyticsService
      .getDashboard(activeVenue.id, 'today')
      .then((res) => {
        if (!cancelled) setTodayAnalytics(res);
      })
      .catch(() => {
        if (!cancelled) setTodayAnalytics(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTodayAnalytics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [backendConnected, activeVenue.id, currentUser?.role, tokens.length]);

  const handleQuickAiBrief = async () => {
    if (aiBriefingLoading) return;
    setAiBriefingLoading(true);
    try {
      const res = await aiService.askOperationsInsights(activeVenue.id, {
        focus: 'general',
        question:
          'Summarize live queue bottlenecks, ML wait time vs SLA, physical occupancy, and priority staffing moves in 3 bullets.',
      });
      setAiBriefing(res);
    } catch {
      setAiBriefing(null);
    } finally {
      setAiBriefingLoading(false);
    }
  };

  const dashboardChartAnalytics: VenueAnalytics = useMemo(() => {
    if (!todayAnalytics || todayAnalytics.venueId !== activeVenue.id) {
      return analytics;
    }

    const hourlyLabels = todayAnalytics.peakVisitingHours.map((h) => h.label);
    const digitalTokens = todayAnalytics.peakVisitingHours.map((h) => h.visitors);
    const irFootfall = todayAnalytics.peakVisitingHours.map((h, idx) =>
      Math.max(h.irEntries, digitalTokens[idx] ?? 0)
    );
    const baseActual = todayAnalytics.averageWaitMin || metrics.averageWaitMin;
    const basePred = mlPrediction?.predictedWaitMin ?? baseActual;
    const actualWaitTrend = todayAnalytics.congestionHistory.map((c) =>
      c.queueDepth > 0 ? Number(Math.max(1.5, (baseActual * c.congestionScore) / 45).toFixed(1)) : baseActual
    );
    const predictedWaitTrend = todayAnalytics.congestionHistory.map((c, idx) =>
      Number(((actualWaitTrend[idx] * 0.45) + (basePred * 0.55) + (c.peakDensityPct > 70 ? 1.2 : 0)).toFixed(1))
    );

    return {
      ...analytics,
      hourlyLabels: hourlyLabels.length > 0 ? hourlyLabels : analytics.hourlyLabels,
      digitalTokens: digitalTokens.length > 0 ? digitalTokens : analytics.digitalTokens,
      irFootfall: irFootfall.length > 0 ? irFootfall : analytics.irFootfall,
      actualWaitTrend: actualWaitTrend.length > 0 ? actualWaitTrend : analytics.actualWaitTrend,
      predictedWaitTrend:
        predictedWaitTrend.length > 0 ? predictedWaitTrend : analytics.predictedWaitTrend,
      slaCompliancePct: todayAnalytics.slaCompliancePct,
    };
  }, [todayAnalytics, activeVenue.id, analytics, metrics.averageWaitMin, mlPrediction]);

  if (venueLoading && counters.length === 0) {
    return <DashboardSkeleton />;
  }

  const visitorDeltaPct = Math.round(
    ((metrics.totalVisitorsToday - metrics.yesterdayVisitors) /
      Math.max(1, metrics.yesterdayVisitors)) *
      100
  );
  const deltaSign = visitorDeltaPct >= 0 ? '+' : '';

  const congestionMeta = getCongestionMeta(optimizationReport.congestionLevel);
  const activePriorityTokens = tokens
    .filter((t) => t.status === 'Waiting' || t.status === 'Serving' || t.status === 'Called')
    .slice(0, 6);

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Venue Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-lg bg-navy-900 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-sky-300">
            {getDomainLabel(activeVenue.domain)}
          </span>
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            <span>{activeVenue.location}</span>
          </div>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700">
            <Sparkles className="h-3.5 w-3.5" />
            {settings.mlWaitPredictionEnabled ? 'Scikit-learn Wait Engine Active' : 'Static Heuristic Mode'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canRoleAccessTab(currentUser?.role, 'counters') && (
            <button
              type="button"
              onClick={() => setActiveTab('counters')}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Counter Console
            </button>
          )}
          {canRoleAccessTab(currentUser?.role, 'iot') && (
            <button
              type="button"
              onClick={() => setActiveTab('iot')}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              IoT Telemetry
            </button>
          )}
        </div>
      </div>

      {/* Live WebSocket Token Call Banner */}
      {latestAnnouncement && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-300 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 px-5 py-3.5 text-white shadow-lg animate-fade-in-up">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
              <BellRing className="h-4 w-4 animate-bounce" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                {latestAnnouncement.eventType === 'recalled'
                  ? `Token Recalled (×${latestAnnouncement.recallCount})`
                  : 'Live Token Call Sync'}
              </p>
              <p className="font-mono text-sm font-extrabold text-white">
                {latestAnnouncement.tokenNumber} → {latestAnnouncement.counterCode} •{' '}
                {latestAnnouncement.visitorName} ({latestAnnouncement.serviceCategory})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissAnnouncement}
            className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-white/20"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Concise Live Optimization Jump Banner when Recommendations Exist */}
      {optimizationReport.recommendations.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-amber-950 shadow-sm">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="rounded-lg bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-white">
              {optimizationReport.congestionLevel}
            </span>
            <span className="font-semibold">
              {optimizationReport.recommendations[0].message}
            </span>
          </div>
          <a
            href="#optimization-engine"
            className="inline-flex items-center gap-1 rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-navy-800"
          >
            Review ({optimizationReport.recommendations.length})
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* 6 Core Dashboard Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {/* 1. Total Visitors & Live IR Occupancy */}
        <StatCard
          title="Total Visitors Today"
          value={metrics.totalVisitorsToday.toLocaleString()}
          delta={`${deltaSign}${visitorDeltaPct}% vs yesterday`}
          deltaTone={visitorDeltaPct >= 0 ? 'positive' : 'negative'}
          icon={Users}
          subtitle={`Live occupancy: ${metrics.netPhysicalOccupancy} (In ${metrics.totalEntriesToday} / Out ${metrics.totalExitsToday})`}
          footer={
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-500">
                Sensors: {metrics.onlineSensors} Online
                {metrics.errorSensors > 0 ? ` • ${metrics.errorSensors} Error` : ''}
                {metrics.offlineSensors > 0 ? ` • ${metrics.offlineSensors} Offline` : ''}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  simulatorStatus.mode === 'simulation'
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {simulatorStatus.mode === 'simulation' ? 'Simulated' : 'Hardware'}
              </span>
            </div>
          }
        />

        {/* 2. Currently Waiting Visitors */}
        <StatCard
          title="Currently Waiting Visitors"
          value={metrics.waitingVisitors}
          icon={Clock}
          delta={
            metrics.priorityWaitingCount > 0
              ? `${metrics.priorityWaitingCount} priority`
              : 'All standard'
          }
          deltaTone={metrics.priorityWaitingCount > 0 ? 'neutral' : 'positive'}
          subtitle="Active tickets awaiting counter assignment"
        />

        {/* 3. Currently Serving Token (Featured Navy Card) */}
        <StatCard
          variant="navy"
          title="Currently Serving Token"
          value={metrics.primaryServingToken?.tokenNumber ?? 'Available'}
          icon={BellRing}
          delta={
            metrics.primaryServingToken?.counterCode
              ? `Counter ${metrics.primaryServingToken.counterCode}`
              : 'All idle'
          }
          subtitle={
            metrics.currentlyServingTokens.length > 1
              ? `${metrics.currentlyServingTokens.length} active calls synced to lobby display`
              : 'Synced with public lobby display board'
          }
          footer={
            metrics.currentlyServingTokens.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {metrics.currentlyServingTokens.slice(0, 4).map((t) => (
                  <span
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-200 ring-1 ring-white/10"
                  >
                    {t.tokenNumber} → {t.counterCode}
                  </span>
                ))}
              </div>
            ) : undefined
          }
        />

        {/* 4. Average / ML Predicted Waiting Time */}
        <StatCard
          title="Predicted Waiting Time"
          value={formatMinutes(mlPrediction?.predictedWaitMin ?? metrics.averageWaitMin)}
          icon={Gauge}
          delta={
            mlPrediction
              ? mlPrediction.isExperimental
                ? 'Experimental (Baseline)'
                : `ML Calibrated`
              : `SLA ≤ ${activeVenue.slaWaitMinutes}m`
          }
          deltaTone={
            (mlPrediction?.predictedWaitMin ?? metrics.averageWaitMin) <= activeVenue.slaWaitMinutes
              ? 'positive'
              : 'negative'
          }
          subtitle={
            mlPrediction
              ? `Actual avg: ${mlPrediction.actualAvgWaitMin}m • Range: ${mlPrediction.confidenceIntervalMin[0]}–${mlPrediction.confidenceIntervalMin[1]}m (${mlPrediction.confidencePct}% conf.)`
              : `SLA target ≤ ${activeVenue.slaWaitMinutes}m`
          }
          footer={
            mlPrediction ? (
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-500">
                  {mlPrediction.isExperimental
                    ? `Experimental (${mlPrediction.realSamplesCount}/${mlPrediction.minRealSamplesRequired} real logs)`
                    : `${mlPrediction.modelName}`}
                </span>
                <span className="font-mono font-semibold text-sky-700">
                  ±{mlPrediction.uncertaintyMarginMin}m
                </span>
              </div>
            ) : undefined
          }
        />

        {/* 5. Active Service Counters */}
        <StatCard
          title="Active Service Counters"
          value={`${metrics.activeCounters} / ${metrics.totalCounters}`}
          icon={MonitorCheck}
          delta={`${Math.round((metrics.activeCounters / Math.max(1, metrics.totalCounters)) * 100)}% capacity`}
          deltaTone="positive"
          subtitle="Online staff consoles accepting queue tickets"
          footer={
            <div className="flex flex-wrap items-center gap-1.5">
              {counters.map((c) => (
                <span
                  key={c.id}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                    c.status === 'online'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : c.status === 'paused'
                        ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {c.code}
                </span>
              ))}
            </div>
          }
        />

        {/* 6. Queue Congestion Status */}
        <StatCard
          title="Queue Congestion Status"
          value={optimizationReport.congestionLevel}
          icon={
            optimizationReport.congestionLevel === 'High' ||
            optimizationReport.congestionLevel === 'Critical'
              ? Flame
              : ShieldCheck
          }
          badge={
            <StatusBadge
              label={`${metrics.peakDensityPct}% Peak Lane Density`}
              tone={getCongestionTone(optimizationReport.congestionLevel)}
              pulse={
                optimizationReport.congestionLevel === 'High' ||
                optimizationReport.congestionLevel === 'Critical'
              }
            />
          }
          subtitle={congestionMeta.summary}
          footer={
            currentUser?.role === 'super_admin' ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={triggerCrowdSurge}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                >
                  Simulate IoT Surge
                </button>
                <button
                  type="button"
                  onClick={normalizeSensors}
                  className="text-[11px] font-semibold text-sky-700 hover:text-sky-800"
                >
                  Reset Baseline
                </button>
              </div>
            ) : canRoleAccessTab(currentUser?.role, 'analytics') ? (
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800"
              >
                Open Analytics
                <ArrowRight className="h-3 w-3" />
              </button>
            ) : (
              <span className="text-[11px] text-slate-600">
                Optimization monitoring active
              </span>
            )
          }
        />
      </div>

      {/* Intelligent Queue Optimization Engine & Admin-Confirmed Recommendations */}
      <div id="optimization-engine">
        <OptimizationRecommendationsPanel
          report={optimizationReport}
          applyingRecommendationId={applyingRecommendationId}
          onConfirmAction={applyOptimizationAction}
        />
      </div>

      {/* Interactive Analytics Charts Row */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                ML Wait-Time Prediction vs Actual Trend
              </h3>
              <p className="text-xs text-slate-500">
                Scikit-learn forecast accuracy against completed ServiceLogs
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-navy-900">
              R² {mlStatus?.r2Score ?? analytics.mlMetrics.r2Score}
            </span>
          </div>
          {loadingTodayAnalytics && !todayAnalytics ? (
            <ChartSkeleton />
          ) : dashboardChartAnalytics.hourlyLabels.length > 0 ? (
            <WaitTimeTrendChart
              analytics={dashboardChartAnalytics}
              slaTargetMin={activeVenue.slaWaitMinutes}
            />
          ) : (
            <EmptyState
              title="No hourly trend records yet"
              description="Live wait-time trends render automatically as database telemetry accumulates."
              compact
            />
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                IR Physical Footfall vs Digital Tokens
              </h3>
              <p className="text-xs text-slate-500">
                Detects un-ticketed walk-in queues via ESP32 IR gates
              </p>
            </div>
            {canRoleAccessTab(currentUser?.role, 'analytics') && (
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800"
              >
                Full reports
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {loadingTodayAnalytics && !todayAnalytics ? (
            <ChartSkeleton />
          ) : dashboardChartAnalytics.hourlyLabels.length > 0 ? (
            <FootfallHourlyChart analytics={dashboardChartAnalytics} />
          ) : (
            <EmptyState
              title="Awaiting IR & token telemetry"
              description="Sensor entries and issued tokens appear hourly once active."
              compact
            />
          )}
        </div>
      </div>

      {/* Gemini AI Queue Insights Card */}
      {settings.aiInsightsEnabled && canRoleAccessTab(currentUser?.role, 'ai-copilot') && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 text-sky-300">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-navy-900">
                  SmartQ AI Operations Insights
                </h3>
                <p className="text-xs text-slate-500">
                  Generate a natural-language bottleneck &amp; staffing summary powered by Gemini API
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={aiBriefingLoading}
                onClick={() => void handleQuickAiBrief()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-navy-800 disabled:opacity-60"
              >
                {aiBriefingLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-sky-300" />
                )}
                {aiBriefingLoading ? 'Analyzing...' : 'Generate AI Briefing'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ai-copilot')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-100"
              >
                Open Copilot
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {aiBriefing && (
            <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/75 p-4 text-xs text-slate-700">
              <p className="whitespace-pre-line leading-relaxed">{aiBriefing.answer}</p>
              <p className="mt-2 text-[10px] font-semibold text-slate-500">
                Source:{' '}
                {aiBriefing.provider === 'gemini'
                  ? `Google Gemini API (${aiBriefing.model})`
                  : 'SmartQ Deterministic Fallback (Set GEMINI_API_KEY for LLM responses)'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Separate Category Queue Summary Strip */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-navy-900">
              Service Category Queues (Real-Time)
            </h3>
            <p className="text-xs text-slate-500">
              Independent waiting queues & estimated wait times per service line
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('live-queue')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800"
          >
            Manage Category Queues
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {serviceQueues.map((q) => (
            <div
              key={q.serviceCode}
              className="rounded-xl border border-slate-200/80 bg-slate-50/75 p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold text-sky-700">
                  {q.serviceCode}
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-500">
                  ~{q.averageWaitMin}m
                </span>
              </div>
              <p className="mt-1 truncate text-xs font-bold text-navy-900">
                {q.serviceCategory}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                <strong className="font-mono text-navy-900">{q.waitingCount}</strong> waiting •{' '}
                {q.currentlyServing[0]
                  ? `Active ${q.currentlyServing[0].tokenNumber}`
                  : 'Desk open'}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Physical Occupancy & Live Priority Queue Snapshot */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <OccupancyMeter
            nodes={iotNodes}
            maxCapacity={activeVenue.maxZoneCapacity}
            surgeThresholdPct={settings.surgeThresholdPct}
            sourceMode={simulatorStatus.mode}
          />
        </div>

        <div className="space-y-3 xl:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-navy-800" />
              <h3 className="text-sm font-bold text-navy-900">Active Queue Snapshot</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('live-queue')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-800"
            >
              Open Live Queue Monitor
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <ActiveQueueTable tokens={activePriorityTokens} compact />
        </div>
      </div>
    </div>
  );
};
