import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FlaskConical,
  Gauge,
  RefreshCw,
  Sliders,
  Timer,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import { CongestionHistoryChart } from '../components/charts/CongestionHistoryChart';
import { CounterUtilizationChart } from '../components/charts/CounterUtilizationChart';
import { PeakHoursChart } from '../components/charts/PeakHoursChart';
import { VenueLoadDoughnutChart } from '../components/charts/VenueLoadDoughnutChart';
import { VisitorsTrendChart } from '../components/charts/VisitorsTrendChart';
import { WaitTimeTrendChart } from '../components/charts/WaitTimeTrendChart';
import { ChartSkeleton, SkeletonBlock } from '../components/common/Skeleton';
import { ErrorState } from '../components/common/StateFeedback';
import { StatCard } from '../components/common/StatCard';
import { StatusBadge } from '../components/common/StatusBadge';
import { useSmartQ } from '../context/SmartQContext';
import { analyticsService } from '../services/analyticsService';
import { mlService } from '../services/mlService';
import {
  AnalyticsDashboardData,
  AnalyticsRangePreset,
  MLPredictionData,
  PriorityLevel,
  VenueAnalytics,
} from '../types';

const SERVICE_COLORS = ['#0EA5E9', '#0F1E36', '#10B981', '#F59E0B', '#6366F1', '#F43F5E'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function buildEmptyDashboardShell(
  venueId: string,
  venueName: string,
  rangePreset: AnalyticsRangePreset,
  startDate: string,
  endDate: string
): AnalyticsDashboardData {
  return {
    venueId,
    venueName,
    rangePreset,
    startDate,
    endDate,
    generatedAt: new Date().toISOString(),
    totalVisitorsInRange: 0,
    visitorsToday: 0,
    visitorsThisWeek: 0,
    avgVisitorsPerDay: 0,
    averageWaitMin: 0,
    averageServiceMin: 0,
    peakHourLabel: '—',
    peakHourVisitors: 0,
    overallCounterUtilizationPct: 0,
    completedTokens: 0,
    cancelledTokens: 0,
    skippedTokens: 0,
    waitingTokens: 0,
    servingTokens: 0,
    completionRatePct: 0,
    cancellationRatePct: 0,
    slaCompliancePct: 0,
    serviceLogSamples: 0,
    visitorsPerDay: [],
    visitorsPerWeek: [],
    peakVisitingHours: [],
    counterUtilization: [],
    congestionHistory: [],
    categoryBreakdown: {},
    statusBreakdown: {},
    categoryPerformance: [],
  };
}

export const AnalyticsPage: React.FC = () => {
  const {
    currentUser,
    activeVenue,
    analytics,
    backendConnected,
    mlPrediction,
    mlStatus,
    retrainMlModels,
    notify,
  } = useSmartQ();

  const [rangePreset, setRangePreset] = useState<AnalyticsRangePreset>('7d');
  const [customStartInput, setCustomStartInput] = useState<string>(() => daysAgoIso(6));
  const [customEndInput, setCustomEndInput] = useState<string>(() => todayIso());
  const [appliedCustomStart, setAppliedCustomStart] = useState<string>(() => daysAgoIso(6));
  const [appliedCustomEnd, setAppliedCustomEnd] = useState<string>(() => todayIso());
  const [trendMode, setTrendMode] = useState<'daily' | 'weekly'>('daily');

  const [dashboardData, setDashboardData] = useState<AnalyticsDashboardData | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [retraining, setRetraining] = useState(false);

  // Interactive ML What-If Scenario Simulator State
  const [simPeopleWaiting, setSimPeopleWaiting] = useState(14);
  const [simCounters, setSimCounters] = useState(2);
  const [simQueueLen, setSimQueueLen] = useState(6);
  const [simAvgService, setSimAvgService] = useState(5.5);
  const [simHour, setSimHour] = useState(11);
  const [simDow, setSimDow] = useState(2);
  const [simHistWait, setSimHistWait] = useState(7.2);
  const [simPriority, setSimPriority] = useState<PriorityLevel>('standard');
  const [customPrediction, setCustomPrediction] = useState<MLPredictionData | null>(null);
  const [predicting, setPredicting] = useState(false);

  const loadAnalytics = useCallback(async () => {
    if (!backendConnected) {
      setDashboardData(null);
      return;
    }
    setLoadingDashboard(true);
    setDashboardError(null);
    try {
      const data = await analyticsService.getDashboard(
        activeVenue.id,
        rangePreset,
        appliedCustomStart,
        appliedCustomEnd
      );
      setDashboardData(data);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to fetch analytics from database';
      setDashboardError(msg);
      notify('Analytics query failed', msg, 'warning');
    } finally {
      setLoadingDashboard(false);
    }
  }, [
    backendConnected,
    activeVenue.id,
    rangePreset,
    appliedCustomStart,
    appliedCustomEnd,
    notify,
  ]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const effectiveDashboard = useMemo(() => {
    if (dashboardData && dashboardData.venueId === activeVenue.id) {
      return dashboardData;
    }
    return buildEmptyDashboardShell(
      activeVenue.id,
      activeVenue.name,
      rangePreset,
      appliedCustomStart,
      appliedCustomEnd
    );
  }, [
    dashboardData,
    activeVenue.id,
    activeVenue.name,
    rangePreset,
    appliedCustomStart,
    appliedCustomEnd,
  ]);

  // Map real DB distributions into existing VenueAnalytics chart props
  const liveChartAnalytics: VenueAnalytics = useMemo(() => {
    const distEntries = Object.entries(effectiveDashboard.categoryBreakdown);
    const serviceDistribution =
      distEntries.length > 0
        ? distEntries.map(([label, count], idx) => ({
            label,
            count,
            color: SERVICE_COLORS[idx % SERVICE_COLORS.length],
          }))
        : effectiveDashboard.categoryPerformance.map((cp, idx) => ({
            label: cp.serviceCategory,
            count: cp.totalTokens,
            color: SERVICE_COLORS[idx % SERVICE_COLORS.length],
          }));

    const dayLabels = effectiveDashboard.visitorsPerDay.map((d) => d.label);
    const actualWaits = effectiveDashboard.visitorsPerDay.map((d) => d.avgWaitMin);
    const predWaits = effectiveDashboard.visitorsPerDay.map((d) =>
      mlPrediction && d.visitors > 0
        ? Number(((d.avgWaitMin + mlPrediction.predictedWaitMin) / 2).toFixed(1))
        : d.avgWaitMin
    );

    return {
      ...analytics,
      hourlyLabels: dayLabels,
      actualWaitTrend: actualWaits,
      predictedWaitTrend: predWaits,
      serviceDistribution,
      slaCompliancePct: effectiveDashboard.slaCompliancePct,
    };
  }, [effectiveDashboard, analytics, mlPrediction]);

  const displayedPred = customPrediction ?? mlPrediction;
  const maeDisplay = mlStatus?.maeMinutes ?? mlPrediction?.maeMinutes ?? 0;
  const rmseDisplay = mlStatus?.rmseMinutes ?? mlPrediction?.rmseMinutes ?? 0;
  const r2Display = mlStatus?.r2Score ?? mlPrediction?.r2Score ?? 0;
  const surgeAccDisplay = mlStatus?.surgeAccuracyPct ?? analytics.mlMetrics.surgeAccuracyPct;
  const isExperimental = mlStatus?.isExperimental ?? mlPrediction?.isExperimental ?? true;
  const realCount = mlStatus?.realSamplesCount ?? mlPrediction?.realSamplesCount ?? 0;
  const minRequired =
    mlStatus?.minRealSamplesRequired ?? mlPrediction?.minRealSamplesRequired ?? 30;

  const handleApplyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStartInput || !customEndInput) {
      notify('Select dates', 'Choose both start and end dates.', 'warning');
      return;
    }
    if (customStartInput > customEndInput) {
      notify('Invalid date range', 'Start date must be on or before end date.', 'warning');
      return;
    }
    setRangePreset('custom');
    setAppliedCustomStart(customStartInput);
    setAppliedCustomEnd(customEndInput);
  };

  const handleDownloadCsv = async () => {
    try {
      const filename = await analyticsService.downloadCsvReport(
        activeVenue.id,
        rangePreset,
        appliedCustomStart,
        appliedCustomEnd
      );
      notify('CSV Report Downloaded', `Saved ${filename} from SQLite analytics`, 'success');
    } catch (err) {
      notify(
        'CSV download failed',
        err instanceof Error ? err.message : 'Unable to export CSV from backend API',
        'warning'
      );
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      await retrainMlModels();
    } finally {
      setRetraining(false);
    }
  };

  const handleRunCustomPrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    setPredicting(true);
    try {
      const res = await mlService.predictCustom({
        venue_id: activeVenue.id,
        service_category: activeVenue.services[0]?.code ?? 'GEN',
        priority: simPriority,
        people_waiting: simPeopleWaiting,
        active_counters: simCounters,
        avg_service_time_min: simAvgService,
        current_queue_length: simQueueLen,
        hour_of_day: simHour,
        day_of_week: simDow,
        historical_avg_wait_min: simHistWait,
      });
      setCustomPrediction(res);
      notify(
        'ML Forecast Computed',
        `Predicted ${res.predictedWaitMin}m (±${res.uncertaintyMarginMin}m) • Congestion: ${res.congestionLevel}`,
        'info'
      );
    } catch (err) {
      notify(
        'Prediction unavailable',
        err instanceof Error ? err.message : 'Ensure FastAPI backend is running',
        'warning'
      );
    } finally {
      setPredicting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Date Filter Bar & CSV Export Header */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-navy-900">
                Real-Time Database Analytics &amp; Reports
              </h2>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200">
                {effectiveDashboard.startDate} → {effectiveDashboard.endDate}
              </span>
              {loadingDashboard && (
                <span className="text-xs font-medium text-slate-400">Syncing DB...</span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Aggregated directly from SQLite `tokens`, `service_logs`, `counters`, and{' '}
              `sensor_event_logs` for <strong>{activeVenue.name}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex flex-wrap items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
              <Calendar className="ml-2 mr-1.5 h-3.5 w-3.5 text-slate-400" />
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: 'Last 7 Days' },
                  { id: '30d', label: 'Last 30 Days' },
                  { id: 'custom', label: 'Custom Range' },
                ] as { id: AnalyticsRangePreset; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRangePreset(opt.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rangePreset === opt.id
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleDownloadCsv()}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800"
            >
              <Download className="h-3.5 w-3.5 text-sky-300" />
              Download CSV Report
            </button>
          </div>
        </div>

        {rangePreset === 'custom' && (
          <form
            onSubmit={handleApplyCustomRange}
            className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Start Date
              </label>
              <input
                type="date"
                value={customStartInput}
                onChange={(e) => setCustomStartInput(e.target.value)}
                className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                End Date
              </label>
              <input
                type="date"
                value={customEndInput}
                onChange={(e) => setCustomEndInput(e.target.value)}
                className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700"
            >
              Apply Custom Range
            </button>
          </form>
        )}
      </div>

      {dashboardError && !loadingDashboard && !dashboardData ? (
        <ErrorState
          title="Database Analytics Unavailable"
          message={dashboardError}
          onRetry={() => void loadAnalytics()}
        />
      ) : loadingDashboard && !dashboardData ? (
        <div className="space-y-6" aria-busy="true">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card space-y-3"
              >
                <SkeletonBlock className="h-3 w-28" />
                <SkeletonBlock className="h-7 w-20" />
                <SkeletonBlock className="h-3 w-36" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <ChartSkeleton />
            </div>
            <div className="xl:col-span-5">
              <ChartSkeleton />
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 8 Database-Driven Core Analytics KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          variant="navy"
          title="Visitors Per Day"
          value={effectiveDashboard.avgVisitorsPerDay}
          icon={Users}
          delta={`${effectiveDashboard.visitorsToday} today`}
          subtitle={`${effectiveDashboard.totalVisitorsInRange} total tokens in window`}
        />
        <StatCard
          title="Visitors This Week"
          value={effectiveDashboard.visitorsThisWeek}
          icon={TrendingUp}
          delta="7-day DB sum"
          deltaTone="positive"
          subtitle="Rolling weekly visitor tokens issued"
        />
        <StatCard
          title="Average Waiting Time"
          value={`${effectiveDashboard.averageWaitMin} min`}
          icon={Clock}
          delta={`SLA ${effectiveDashboard.slaCompliancePct}%`}
          deltaTone={effectiveDashboard.slaCompliancePct >= 85 ? 'positive' : 'negative'}
          subtitle={`Target ≤ ${activeVenue.slaWaitMinutes}m across window`}
        />
        <StatCard
          title="Average Service Time"
          value={`${effectiveDashboard.averageServiceMin} min`}
          icon={Timer}
          delta={`${effectiveDashboard.serviceLogSamples} logs`}
          deltaTone="neutral"
          subtitle="Measured handle duration at counter"
        />
        <StatCard
          title="Peak Visiting Hour"
          value={effectiveDashboard.peakHourLabel}
          icon={Activity}
          delta={`${effectiveDashboard.peakHourVisitors} tokens`}
          deltaTone="neutral"
          subtitle="Highest hourly visitor arrival window"
        />
        <StatCard
          title="Counter Utilization"
          value={`${effectiveDashboard.overallCounterUtilizationPct}%`}
          icon={Gauge}
          delta={`${effectiveDashboard.counterUtilization.filter((c) => c.status === 'online').length} online desks`}
          deltaTone={
            effectiveDashboard.overallCounterUtilizationPct >= 85 ? 'negative' : 'positive'
          }
          subtitle="Average workload across active counters"
        />
        <StatCard
          title="Completed Tokens"
          value={effectiveDashboard.completedTokens}
          icon={CheckCircle2}
          delta={`${effectiveDashboard.completionRatePct}% completion`}
          deltaTone="positive"
          subtitle={`${effectiveDashboard.servingTokens} currently in service`}
        />
        <StatCard
          title="Cancelled Tokens"
          value={effectiveDashboard.cancelledTokens}
          icon={XCircle}
          delta={`${effectiveDashboard.skippedTokens} skipped`}
          deltaTone={effectiveDashboard.cancelledTokens > 0 ? 'negative' : 'neutral'}
          subtitle={`${effectiveDashboard.cancellationRatePct}% cancellation rate`}
        />
      </div>

      {/* Primary Interactive Charts Row 1: Daily/Weekly Visitors + Peak Hours */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-navy-900">
                Visitor Traffic, Completed &amp; Cancelled Tokens
              </h3>
              <p className="text-xs text-slate-500">
                Switch between per-day and per-week token outcomes from SQLite
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setTrendMode('daily')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  trendMode === 'daily'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                Per Day
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('weekly')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  trendMode === 'weekly'
                    ? 'bg-navy-900 text-white'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                Per Week
              </button>
            </div>
          </div>
          <VisitorsTrendChart
            mode={trendMode}
            daily={effectiveDashboard.visitorsPerDay}
            weekly={effectiveDashboard.visitorsPerWeek}
          />
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Peak Visiting Hours</h3>
              <p className="text-xs text-slate-500">
                Peak hour highlighted in rose alongside ESP32 IR entries
              </p>
            </div>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-700">
              Peak: {effectiveDashboard.peakHourLabel}
            </span>
          </div>
          <PeakHoursChart hours={effectiveDashboard.peakVisitingHours} />
        </div>
      </div>

      {/* Interactive Charts Row 2: Counter Utilization + Queue Congestion History */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Counter Utilization (%)</h3>
              <p className="text-xs text-slate-500">
                Per-desk workload percentage derived from tokens &amp; service logs
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-navy-900">
              Avg {effectiveDashboard.overallCounterUtilizationPct}%
            </span>
          </div>
          <CounterUtilizationChart counters={effectiveDashboard.counterUtilization} />
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Queue Congestion History</h3>
              <p className="text-xs text-slate-500">
                Historical congestion score (0–100) and lane density (%) across selected range
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              {effectiveDashboard.congestionHistory.length} intervals
            </span>
          </div>
          <CongestionHistoryChart points={effectiveDashboard.congestionHistory} />
        </div>
      </div>

      {/* Wait-Time Trend & Service Load Breakdown */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7">
          <h3 className="mb-1 text-sm font-bold text-navy-900">
            Recorded Average Wait vs Forecast Trend
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            Daily wait averages against SLA threshold ({activeVenue.slaWaitMinutes}m)
          </p>
          <WaitTimeTrendChart
            analytics={liveChartAnalytics}
            slaTargetMin={activeVenue.slaWaitMinutes}
          />
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-5">
          <h3 className="mb-1 text-sm font-bold text-navy-900">Service Category Breakdown</h3>
          <p className="mb-4 text-xs text-slate-500">
            Share of tokens generated per service line in selected date window
          </p>
          <VenueLoadDoughnutChart analytics={liveChartAnalytics} />
        </div>
      </div>

      {/* Category & Counter Performance Tables */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-6">
          <h3 className="mb-1 text-sm font-bold text-navy-900">
            Service Category DB Performance
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            Completed, cancelled, average wait, and service times per queue category
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Total</th>
                  <th className="px-3 py-2">Completed</th>
                  <th className="px-3 py-2">Cancelled</th>
                  <th className="px-3 py-2">Avg Wait</th>
                  <th className="px-3 py-2">Avg Svc</th>
                  <th className="px-3 py-2">SLA %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {effectiveDashboard.categoryPerformance.map((cp) => (
                  <tr key={cp.serviceCode} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-semibold text-navy-900">
                      <span className="mr-1.5 font-mono text-[10px] text-sky-700">
                        {cp.serviceCode}
                      </span>
                      {cp.serviceCategory}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold">{cp.totalTokens}</td>
                    <td className="px-3 py-2 font-mono text-emerald-700">
                      {cp.completedTokens}
                    </td>
                    <td className="px-3 py-2 font-mono text-rose-600">{cp.cancelledTokens}</td>
                    <td className="px-3 py-2 font-mono">{cp.avgWaitMin}m</td>
                    <td className="px-3 py-2 font-mono">{cp.avgServiceMin}m</td>
                    <td className="px-3 py-2 font-mono font-bold text-navy-900">
                      {cp.slaCompliancePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-6">
          <h3 className="mb-1 text-sm font-bold text-navy-900">Counter Output Ledger</h3>
          <p className="mb-4 text-xs text-slate-500">
            Tokens handled, completions, skips, and utilization per counter
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase text-slate-500">
                  <th className="px-3 py-2">Counter</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Handled</th>
                  <th className="px-3 py-2">Completed</th>
                  <th className="px-3 py-2">Avg Svc</th>
                  <th className="px-3 py-2">Util %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {effectiveDashboard.counterUtilization.map((cu) => (
                  <tr key={cu.counterId} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-semibold text-navy-900">
                      <span className="mr-1.5 font-mono text-[11px] font-bold text-sky-700">
                        {cu.counterCode}
                      </span>
                      {cu.counterName}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge
                        label={cu.status}
                        tone={
                          cu.status === 'online'
                            ? 'emerald'
                            : cu.status === 'paused'
                              ? 'amber'
                              : 'neutral'
                        }
                      />
                    </td>
                    <td className="px-3 py-2 font-mono font-bold">{cu.tokensHandled}</td>
                    <td className="px-3 py-2 font-mono text-emerald-700">
                      {cu.completedTokens}
                    </td>
                    <td className="px-3 py-2 font-mono">{cu.avgServiceMin}m</td>
                    <td className="px-3 py-2 font-mono font-bold text-navy-900">
                      {cu.utilizationPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ML Status Banner + Benchmark Cards + Interactive ML Predictor */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 shadow-card ${
          isExperimental
            ? 'border-amber-200 bg-amber-50/85 text-amber-950'
            : 'border-emerald-200 bg-emerald-50/85 text-emerald-950'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isExperimental ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
            }`}
          >
            {isExperimental ? (
              <FlaskConical className="h-4 w-4" />
            ) : (
              <BrainCircuit className="h-4 w-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold">
                {isExperimental
                  ? 'Scikit-learn ML Status: Experimental — Baseline Fallback Active'
                  : `Calibrated Scikit-learn Model (${mlStatus?.modelName ?? 'RandomForestRegressor'})`}
              </span>
              <StatusBadge
                label={
                  isExperimental
                    ? `Experimental (${realCount}/${minRequired} real logs)`
                    : `Calibrated (${realCount} real logs)`
                }
                tone={isExperimental ? 'amber' : 'emerald'}
              />
            </div>
            <p className="mt-1 text-xs opacity-85">
              MAE: <strong className="font-mono">{maeDisplay}m</strong> • RMSE:{' '}
              <strong className="font-mono">{rmseDisplay}m</strong> • R²:{' '}
              <strong className="font-mono">{r2Display}</strong> • Surge Accuracy:{' '}
              <strong className="font-mono">{surgeAccDisplay}%</strong>
            </p>
          </div>
        </div>

        {currentUser?.role === 'super_admin' ? (
          <button
            type="button"
            disabled={retraining}
            onClick={() => void handleRetrain()}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-sky-300 ${retraining ? 'animate-spin' : ''}`}
            />
            {retraining ? 'Retraining...' : 'Retrain on Historical Data'}
          </button>
        ) : (
          <span className="rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-slate-600">
            ML Retraining: Super Admin Only
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <form
          onSubmit={handleRunCustomPrediction}
          className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-sky-600" />
              <h3 className="text-sm font-bold text-navy-900">
                Interactive ML Wait-Time Predictor
              </h3>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              POST /api/v1/ml/predict
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                People Waiting
              </label>
              <input
                type="number"
                min={0}
                max={200}
                value={simPeopleWaiting}
                onChange={(e) => setSimPeopleWaiting(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Active Counters
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={simCounters}
                onChange={(e) => setSimCounters(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Queue Length
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={simQueueLen}
                onChange={(e) => setSimQueueLen(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Avg Service (m)
              </label>
              <input
                type="number"
                step={0.5}
                min={1}
                max={60}
                value={simAvgService}
                onChange={(e) => setSimAvgService(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Hour (0-23)
              </label>
              <input
                type="number"
                min={0}
                max={23}
                value={simHour}
                onChange={(e) => setSimHour(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Day (0=Mon..6)
              </label>
              <input
                type="number"
                min={0}
                max={6}
                value={simDow}
                onChange={(e) => setSimDow(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">
                Hist. Avg (m)
              </label>
              <input
                type="number"
                step={0.5}
                min={1}
                max={60}
                value={simHistWait}
                onChange={(e) => setSimHistWait(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-navy-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Priority</label>
              <select
                value={simPriority}
                onChange={(e) => setSimPriority(e.target.value as PriorityLevel)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold text-navy-900"
              >
                <option value="standard">Standard</option>
                <option value="priority">Priority</option>
                <option value="emergency">Emergency</option>
              </select>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={predicting}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              <BrainCircuit className="h-3.5 w-3.5 text-sky-300" />
              {predicting ? 'Predicting...' : 'Run ML Prediction'}
            </button>
            {customPrediction && (
              <span className="font-mono text-xs font-bold text-navy-900">
                Result: {customPrediction.predictedWaitMin}m (±
                {customPrediction.uncertaintyMarginMin}m) • {customPrediction.congestionLevel}
              </span>
            )}
          </div>
        </form>

        {displayedPred && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-navy-900">Live ML Inference Summary</h3>
              </div>
              <StatusBadge
                label={displayedPred.congestionLevel}
                tone={
                  displayedPred.congestionLevel === 'High'
                    ? 'rose'
                    : displayedPred.congestionLevel === 'Moderate'
                      ? 'amber'
                      : 'emerald'
                }
              />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Predicted Wait</p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900">
                  {displayedPred.predictedWaitMin} min
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Actual Rolling Wait</p>
                <p className="mt-1 font-mono text-xl font-bold text-navy-900">
                  {displayedPred.actualAvgWaitMin} min
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Confidence Interval</p>
                <p className="mt-1 font-mono text-sm font-bold text-sky-700">
                  {displayedPred.confidenceIntervalMin[0]}–{displayedPred.confidenceIntervalMin[1]}m
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-slate-500">Confidence</p>
                <p className="mt-1 font-mono text-sm font-bold text-emerald-700">
                  {displayedPred.confidencePct}% (±{displayedPred.uncertaintyMarginMin}m)
                </p>
              </div>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-600">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              {displayedPred.statusNote}
            </p>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
};
