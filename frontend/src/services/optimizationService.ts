import {
  ApplyRecommendationInput,
  CongestionLevel,
  CounterOptimizationMetric,
  DistributionProposal,
  LongWaitTokenAlert,
  OptimizationRecommendation,
  OptimizationReportData,
} from '../types';
import { apiRequest } from './apiClient';

interface BackendCounterMetric {
  counter_id: string;
  counter_code: string;
  counter_name: string;
  operator_name: string;
  status: string;
  service_types: string[];
  current_token_number: string | null;
  served_today: number;
  compatible_waiting_count: number;
  allocated_load_count: number;
  utilization_pct: number;
  is_congested: boolean;
  is_inactive: boolean;
  inactive_reason: string | null;
}

interface BackendLongWaitAlert {
  token_id: string;
  visitor_name: string;
  service_category: string;
  service_code: string;
  priority: string;
  queue_position: number;
  elapsed_wait_min: number;
  estimated_wait_min: number;
  sla_target_min: number;
  excess_min: number;
  severity: CongestionLevel;
}

interface BackendDistributionProposal {
  token_id: string;
  visitor_name: string;
  service_category: string;
  service_code: string;
  priority: string;
  queue_position: number;
  recommended_counter_id: string;
  recommended_counter_code: string;
  reason: string;
}

interface BackendOptimizationRecommendation {
  id: string;
  action_type: OptimizationRecommendation['actionType'];
  severity: CongestionLevel;
  title: string;
  message: string;
  target_counter_id: string | null;
  target_counter_code: string | null;
  target_token_id: string | null;
  service_code: string | null;
  requires_confirmation: boolean;
}

interface BackendOptimizationReport {
  venue_id: string;
  congestion_level: CongestionLevel;
  congestion_score: number;
  overall_utilization_pct: number;
  waiting_total: number;
  online_counters: number;
  total_counters: number;
  inactive_counters_count: number;
  congested_counters_count: number;
  auto_apply_enabled: boolean;
  counter_metrics: BackendCounterMetric[];
  long_waiting_tokens: BackendLongWaitAlert[];
  proposed_distributions: BackendDistributionProposal[];
  recommendations: BackendOptimizationRecommendation[];
}

interface BackendApplyResponse {
  applied: boolean;
  message: string;
  report: BackendOptimizationReport;
}

function mapCounterMetric(raw: BackendCounterMetric): CounterOptimizationMetric {
  return {
    counterId: raw.counter_id,
    counterCode: raw.counter_code,
    counterName: raw.counter_name,
    operatorName: raw.operator_name,
    status: raw.status,
    serviceTypes: raw.service_types,
    currentTokenNumber: raw.current_token_number,
    servedToday: raw.served_today,
    compatibleWaitingCount: raw.compatible_waiting_count,
    allocatedLoadCount: raw.allocated_load_count,
    utilizationPct: raw.utilization_pct,
    isCongested: raw.is_congested,
    isInactive: raw.is_inactive,
    inactiveReason: raw.inactive_reason,
  };
}

function mapLongWaitAlert(raw: BackendLongWaitAlert): LongWaitTokenAlert {
  return {
    tokenId: raw.token_id,
    visitorName: raw.visitor_name,
    serviceCategory: raw.service_category,
    serviceCode: raw.service_code,
    priority: raw.priority,
    queuePosition: raw.queue_position,
    elapsedWaitMin: raw.elapsed_wait_min,
    estimatedWaitMin: raw.estimated_wait_min,
    slaTargetMin: raw.sla_target_min,
    excessMin: raw.excess_min,
    severity: raw.severity,
  };
}

function mapDistributionProposal(raw: BackendDistributionProposal): DistributionProposal {
  return {
    tokenId: raw.token_id,
    visitorName: raw.visitor_name,
    serviceCategory: raw.service_category,
    serviceCode: raw.service_code,
    priority: raw.priority,
    queuePosition: raw.queue_position,
    recommendedCounterId: raw.recommended_counter_id,
    recommendedCounterCode: raw.recommended_counter_code,
    reason: raw.reason,
  };
}

function mapRecommendation(
  raw: BackendOptimizationRecommendation
): OptimizationRecommendation {
  return {
    id: raw.id,
    actionType: raw.action_type,
    severity: raw.severity,
    title: raw.title,
    message: raw.message,
    targetCounterId: raw.target_counter_id,
    targetCounterCode: raw.target_counter_code,
    targetTokenId: raw.target_token_id,
    serviceCode: raw.service_code,
    requiresConfirmation: raw.requires_confirmation,
  };
}

function mapOptimizationReport(raw: BackendOptimizationReport): OptimizationReportData {
  return {
    venueId: raw.venue_id,
    congestionLevel: raw.congestion_level,
    congestionScore: raw.congestion_score,
    overallUtilizationPct: raw.overall_utilization_pct,
    waitingTotal: raw.waiting_total,
    onlineCounters: raw.online_counters,
    totalCounters: raw.total_counters,
    inactiveCountersCount: raw.inactive_counters_count,
    congestedCountersCount: raw.congested_counters_count,
    autoApplyEnabled: raw.auto_apply_enabled,
    counterMetrics: raw.counter_metrics.map(mapCounterMetric),
    longWaitingTokens: raw.long_waiting_tokens.map(mapLongWaitAlert),
    proposedDistributions: raw.proposed_distributions.map(mapDistributionProposal),
    recommendations: raw.recommendations.map(mapRecommendation),
  };
}

export const optimizationService = {
  getReport: async (venueId: string): Promise<OptimizationReportData> => {
    const raw = await apiRequest<BackendOptimizationReport>(
      `/venues/${encodeURIComponent(venueId)}/optimization`
    );
    return mapOptimizationReport(raw);
  },

  applyRecommendation: async (
    venueId: string,
    payload: ApplyRecommendationInput
  ): Promise<{ applied: boolean; message: string; report: OptimizationReportData }> => {
    const raw = await apiRequest<BackendApplyResponse>(
      `/venues/${encodeURIComponent(venueId)}/optimization/apply`,
      {
        method: 'POST',
        body: JSON.stringify({
          action_type: payload.actionType,
          target_counter_id: payload.targetCounterId ?? null,
          target_token_id: payload.targetTokenId ?? null,
          service_code: payload.serviceCode ?? null,
          call_next_after_activate: payload.callNextAfterActivate ?? false,
        }),
      }
    );
    return {
      applied: raw.applied,
      message: raw.message,
      report: mapOptimizationReport(raw.report),
    };
  },
};
