import {
  AnalyticsDashboardData,
  AnalyticsRangePreset,
  CongestionLevel,
} from '../types';
import { ApiError, apiRequest, getStoredAuthToken } from './apiClient';

const API_BASE_URL =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL ||
  '/api/v1';

interface BackendAnalyticsDashboard {
  venue_id: string;
  venue_name: string;
  range_preset: AnalyticsRangePreset;
  start_date: string;
  end_date: string;
  generated_at: string;
  total_visitors_in_range: number;
  visitors_today: number;
  visitors_this_week: number;
  avg_visitors_per_day: number;
  average_wait_min: number;
  average_service_min: number;
  peak_hour_label: string;
  peak_hour_visitors: number;
  overall_counter_utilization_pct: number;
  completed_tokens: number;
  cancelled_tokens: number;
  skipped_tokens: number;
  waiting_tokens: number;
  serving_tokens: number;
  completion_rate_pct: number;
  cancellation_rate_pct: number;
  sla_compliance_pct: number;
  service_log_samples: number;
  visitors_per_day: {
    date: string;
    label: string;
    visitors: number;
    completed: number;
    cancelled: number;
    ir_entries: number;
    avg_wait_min: number;
    avg_service_min: number;
  }[];
  visitors_per_week: {
    week_key: string;
    label: string;
    visitors: number;
    completed: number;
    cancelled: number;
    avg_wait_min: number;
  }[];
  peak_visiting_hours: {
    hour: number;
    label: string;
    visitors: number;
    ir_entries: number;
    is_peak: boolean;
  }[];
  counter_utilization: {
    counter_id: string;
    counter_code: string;
    counter_name: string;
    status: string;
    tokens_handled: number;
    completed_tokens: number;
    skipped_tokens: number;
    avg_service_min: number;
    utilization_pct: number;
  }[];
  congestion_history: {
    label: string;
    congestion_score: number;
    congestion_level: CongestionLevel;
    peak_density_pct: number;
    queue_depth: number;
  }[];
  category_breakdown: Record<string, number>;
  status_breakdown: Record<string, number>;
  category_performance: {
    service_code: string;
    service_category: string;
    total_tokens: number;
    completed_tokens: number;
    cancelled_tokens: number;
    avg_wait_min: number;
    avg_service_min: number;
    sla_compliance_pct: number;
  }[];
}

function mapDashboard(raw: BackendAnalyticsDashboard): AnalyticsDashboardData {
  return {
    venueId: raw.venue_id,
    venueName: raw.venue_name,
    rangePreset: raw.range_preset,
    startDate: raw.start_date,
    endDate: raw.end_date,
    generatedAt: raw.generated_at,
    totalVisitorsInRange: raw.total_visitors_in_range,
    visitorsToday: raw.visitors_today,
    visitorsThisWeek: raw.visitors_this_week,
    avgVisitorsPerDay: raw.avg_visitors_per_day,
    averageWaitMin: raw.average_wait_min,
    averageServiceMin: raw.average_service_min,
    peakHourLabel: raw.peak_hour_label,
    peakHourVisitors: raw.peak_hour_visitors,
    overallCounterUtilizationPct: raw.overall_counter_utilization_pct,
    completedTokens: raw.completed_tokens,
    cancelledTokens: raw.cancelled_tokens,
    skippedTokens: raw.skipped_tokens,
    waitingTokens: raw.waiting_tokens,
    servingTokens: raw.serving_tokens,
    completionRatePct: raw.completion_rate_pct,
    cancellationRatePct: raw.cancellation_rate_pct,
    slaCompliancePct: raw.sla_compliance_pct,
    serviceLogSamples: raw.service_log_samples,
    visitorsPerDay: raw.visitors_per_day.map((d) => ({
      date: d.date,
      label: d.label,
      visitors: d.visitors,
      completed: d.completed,
      cancelled: d.cancelled,
      irEntries: d.ir_entries,
      avgWaitMin: d.avg_wait_min,
      avgServiceMin: d.avg_service_min,
    })),
    visitorsPerWeek: raw.visitors_per_week.map((w) => ({
      weekKey: w.week_key,
      label: w.label,
      visitors: w.visitors,
      completed: w.completed,
      cancelled: w.cancelled,
      avgWaitMin: w.avg_wait_min,
    })),
    peakVisitingHours: raw.peak_visiting_hours.map((h) => ({
      hour: h.hour,
      label: h.label,
      visitors: h.visitors,
      irEntries: h.ir_entries,
      isPeak: h.is_peak,
    })),
    counterUtilization: raw.counter_utilization.map((c) => ({
      counterId: c.counter_id,
      counterCode: c.counter_code,
      counterName: c.counter_name,
      status: c.status,
      tokensHandled: c.tokens_handled,
      completedTokens: c.completed_tokens,
      skippedTokens: c.skipped_tokens,
      avgServiceMin: c.avg_service_min,
      utilizationPct: c.utilization_pct,
    })),
    congestionHistory: raw.congestion_history.map((ch) => ({
      label: ch.label,
      congestionScore: ch.congestion_score,
      congestionLevel: ch.congestion_level,
      peakDensityPct: ch.peak_density_pct,
      queueDepth: ch.queue_depth,
    })),
    categoryBreakdown: raw.category_breakdown,
    statusBreakdown: raw.status_breakdown,
    categoryPerformance: raw.category_performance.map((cp) => ({
      serviceCode: cp.service_code,
      serviceCategory: cp.service_category,
      totalTokens: cp.total_tokens,
      completedTokens: cp.completed_tokens,
      cancelledTokens: cp.cancelled_tokens,
      avgWaitMin: cp.avg_wait_min,
      avgServiceMin: cp.avg_service_min,
      slaCompliancePct: cp.sla_compliance_pct,
    })),
  };
}

function buildRangeQuery(
  rangePreset: AnalyticsRangePreset,
  startDate?: string,
  endDate?: string
): string {
  const params = new URLSearchParams({ range_preset: rangePreset });
  if (rangePreset === 'custom' && startDate && endDate) {
    params.set('start_date', startDate);
    params.set('end_date', endDate);
  }
  return params.toString();
}

export const analyticsService = {
  getDashboard: async (
    venueId: string,
    rangePreset: AnalyticsRangePreset = '7d',
    startDate?: string,
    endDate?: string
  ): Promise<AnalyticsDashboardData> => {
    const qs = buildRangeQuery(rangePreset, startDate, endDate);
    const raw = await apiRequest<BackendAnalyticsDashboard>(
      `/venues/${encodeURIComponent(venueId)}/analytics/dashboard?${qs}`
    );
    return mapDashboard(raw);
  },

  downloadCsvReport: async (
    venueId: string,
    rangePreset: AnalyticsRangePreset = '7d',
    startDate?: string,
    endDate?: string
  ): Promise<string> => {
    const qs = buildRangeQuery(rangePreset, startDate, endDate);
    const token = getStoredAuthToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(
      `${API_BASE_URL}/venues/${encodeURIComponent(venueId)}/analytics/export?${qs}`,
      { headers }
    );
    if (!response.ok) {
      let msg = `CSV export failed (${response.status})`;
      try {
        const body = (await response.json()) as { detail?: string };
        if (body?.detail) msg = body.detail;
      } catch {
        // Ignore parse error
      }
      throw new ApiError(response.status, msg);
    }

    const csvText = await response.text();
    const filename = `smartq-analytics-${venueId}-${rangePreset}.csv`;
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    return filename;
  },
};
