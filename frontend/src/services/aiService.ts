import { AIChatMessage, AIChatResponse, AIStatusData } from '../types';
import { apiRequest } from './apiClient';

interface BackendAIStatusResponse {
  configured: boolean;
  provider: string;
  model: string;
  endpoint_ready: boolean;
  capabilities: string[];
  note: string;
}

interface BackendAIChatResponse {
  answer: string;
  provider: 'gemini' | 'local_fallback';
  model: string;
  mode: 'operations_insights' | 'visitor_support';
  configured: boolean;
  fallback_reason: string | null;
  generated_at: string;
  context_snapshot: {
    venue_id: string;
    venue_name: string;
    waiting_count: number;
    active_counters: number;
    total_counters: number;
    predicted_wait_min: number;
    actual_avg_wait_min: number;
    congestion_level: string;
    net_occupancy: number;
    tracked_token_id: string | null;
    tracked_token_status: string | null;
  };
  suggested_prompts: string[];
}

function mapChatResponse(raw: BackendAIChatResponse): AIChatResponse {
  return {
    answer: raw.answer,
    provider: raw.provider,
    model: raw.model,
    mode: raw.mode,
    configured: raw.configured,
    fallbackReason: raw.fallback_reason,
    generatedAt: raw.generated_at,
    contextSnapshot: {
      venueId: raw.context_snapshot.venue_id,
      venueName: raw.context_snapshot.venue_name,
      waitingCount: raw.context_snapshot.waiting_count,
      activeCounters: raw.context_snapshot.active_counters,
      totalCounters: raw.context_snapshot.total_counters,
      predictedWaitMin: raw.context_snapshot.predicted_wait_min,
      actualAvgWaitMin: raw.context_snapshot.actual_avg_wait_min,
      congestionLevel: raw.context_snapshot.congestion_level,
      netOccupancy: raw.context_snapshot.net_occupancy,
      trackedTokenId: raw.context_snapshot.tracked_token_id,
      trackedTokenStatus: raw.context_snapshot.tracked_token_status,
    },
    suggestedPrompts: raw.suggested_prompts,
  };
}

export const aiService = {
  getStatus: async (): Promise<AIStatusData> => {
    const raw = await apiRequest<BackendAIStatusResponse>('/ai/status');
    return {
      configured: raw.configured,
      provider: raw.provider,
      model: raw.model,
      endpointReady: raw.endpoint_ready,
      capabilities: raw.capabilities,
      note: raw.note,
    };
  },

  askOperationsInsights: async (
    venueId: string,
    payload: {
      question: string;
      focus?: 'general' | 'bottlenecks' | 'staffing' | 'iot';
      history?: AIChatMessage[];
    }
  ): Promise<AIChatResponse> => {
    const raw = await apiRequest<BackendAIChatResponse>(
      `/venues/${encodeURIComponent(venueId)}/ai/insights`,
      {
        method: 'POST',
        body: JSON.stringify({
          question: payload.question,
          focus: payload.focus ?? 'general',
          history: payload.history ?? [],
        }),
      }
    );
    return mapChatResponse(raw);
  },

  askVisitorSupport: async (
    venueId: string,
    payload: {
      question: string;
      tokenId?: string;
      history?: AIChatMessage[];
    }
  ): Promise<AIChatResponse> => {
    const raw = await apiRequest<BackendAIChatResponse>(
      `/venues/${encodeURIComponent(venueId)}/ai/visitor-support`,
      {
        method: 'POST',
        body: JSON.stringify({
          question: payload.question,
          token_id: payload.tokenId || undefined,
          history: payload.history ?? [],
        }),
      }
    );
    return mapChatResponse(raw);
  },
};
