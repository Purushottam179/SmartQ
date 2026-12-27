import {
  CheckInSource,
  Counter,
  CounterStatus,
  DomainType,
  PriorityLevel,
  QueueToken,
  ServiceQueueSnapshot,
  TokenStatus,
  Venue,
} from '../types';
import { apiRequest } from './apiClient';

interface BackendServiceConfig {
  code: string;
  name: string;
  prefix: string;
  avg_service_min: number;
  sla_target_min: number;
  stages: number;
}

interface BackendVenue {
  id: string;
  code: string;
  name: string;
  short_name: string;
  domain: DomainType;
  location: string;
  sla_wait_minutes: number;
  max_zone_capacity: number;
  total_visitors_today: number;
  yesterday_visitors: number;
  services: BackendServiceConfig[];
}

export interface BackendCounter {
  id: string;
  venue_id: string;
  code: string;
  name: string;
  operator_name: string;
  operator_initials: string;
  service_types: string[];
  status: CounterStatus;
  current_token_id: number | null;
  current_token_number: string | null;
  served_today: number;
  avg_handle_min: number;
  efficiency_pct: number;
  active_since: string;
}

export interface BackendToken {
  id: number;
  token_id: string;
  venue_id: string;
  counter_id: string | null;
  counter_code: string | null;
  visitor_name: string;
  phone_masked: string;
  service_category: string;
  service_code: string;
  priority: PriorityLevel;
  status: TokenStatus;
  source: CheckInSource;
  stage: number;
  total_stages: number;
  queue_position: number;
  estimated_wait_min: number;
  actual_wait_min: number | null;
  recall_count?: number;
  last_recalled_at?: string | null;
  created_at: string;
  called_at: string | null;
  completed_at: string | null;
  notes?: string | null;
}

export interface BackendServiceQueueSnapshot {
  service_code: string;
  service_category: string;
  waiting_count: number;
  active_counters_count: number;
  average_wait_min: number;
  currently_serving: BackendToken[];
  waiting_tokens: BackendToken[];
}

export function mapVenue(raw: BackendVenue): Venue {
  return {
    id: raw.id,
    code: raw.code,
    name: raw.name,
    shortName: raw.short_name,
    domain: raw.domain,
    location: raw.location,
    slaWaitMinutes: raw.sla_wait_minutes,
    maxZoneCapacity: raw.max_zone_capacity,
    totalVisitorsToday: raw.total_visitors_today,
    yesterdayVisitors: raw.yesterday_visitors,
    services: raw.services.map((s) => ({
      code: s.code,
      name: s.name,
      prefix: s.prefix,
      avgServiceMin: s.avg_service_min,
      slaTargetMin: s.sla_target_min,
      stages: s.stages,
    })),
  };
}

export function mapCounter(raw: BackendCounter): Counter {
  return {
    id: raw.id,
    venueId: raw.venue_id,
    code: raw.code,
    name: raw.name,
    operatorName: raw.operator_name,
    operatorInitials: raw.operator_initials,
    serviceTypes: raw.service_types,
    status: raw.status,
    currentTokenId: raw.current_token_id !== null ? String(raw.current_token_id) : null,
    currentTokenNumber: raw.current_token_number,
    servedToday: raw.served_today,
    avgHandleMin: raw.avg_handle_min,
    efficiencyPct: raw.efficiency_pct,
    activeSince: raw.active_since,
  };
}

export function mapToken(raw: BackendToken): QueueToken {
  return {
    id: String(raw.id),
    venueId: raw.venue_id,
    tokenNumber: raw.token_id,
    visitorName: raw.visitor_name,
    phoneMasked: raw.phone_masked,
    serviceCategory: raw.service_category,
    serviceType: raw.service_code,
    priority: raw.priority,
    status: raw.status,
    source: raw.source,
    stage: raw.stage,
    totalStages: raw.total_stages,
    queuePosition: raw.queue_position,
    counterId: raw.counter_id,
    counterCode: raw.counter_code,
    predictedWaitMin: raw.estimated_wait_min,
    actualWaitMin: raw.actual_wait_min,
    recallCount: raw.recall_count ?? 0,
    lastRecalledAt: raw.last_recalled_at ?? null,
    issuedAt: raw.created_at,
    calledAt: raw.called_at,
    completedAt: raw.completed_at,
    notes: raw.notes ?? undefined,
  };
}

export function mapServiceQueueSnapshot(
  raw: BackendServiceQueueSnapshot
): ServiceQueueSnapshot {
  return {
    serviceCode: raw.service_code,
    serviceCategory: raw.service_category,
    waitingCount: raw.waiting_count,
    activeCountersCount: raw.active_counters_count,
    averageWaitMin: raw.average_wait_min,
    currentlyServing: raw.currently_serving.map(mapToken),
    waitingTokens: raw.waiting_tokens.map(mapToken),
  };
}

export interface CreateTokenApiPayload {
  venue_id: string;
  visitor_name: string;
  phone_masked?: string;
  service_category: string;
  priority?: PriorityLevel;
  source: CheckInSource;
  notes?: string;
  token_id?: string;
}

export const queueService = {
  checkHealth: () => apiRequest<{ status: string; database: string }>('/health'),

  getVenues: async (): Promise<Venue[]> => {
    const data = await apiRequest<BackendVenue[]>('/venues');
    return data.map(mapVenue);
  },

  updateVenue: async (
    venueId: string,
    patch: { sla_wait_minutes?: number; max_zone_capacity?: number }
  ): Promise<Venue> => {
    const data = await apiRequest<BackendVenue>(`/venues/${venueId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapVenue(data);
  },

  getCounters: async (venueId: string): Promise<Counter[]> => {
    const data = await apiRequest<BackendCounter[]>(`/venues/${venueId}/counters`);
    return data.map(mapCounter);
  },

  getServiceQueues: async (venueId: string): Promise<ServiceQueueSnapshot[]> => {
    const data = await apiRequest<BackendServiceQueueSnapshot[]>(`/venues/${venueId}/queues`);
    return data.map(mapServiceQueueSnapshot);
  },

  createCounter: async (payload: {
    venue_id: string;
    code: string;
    name: string;
    operator_name: string;
    service_types: string[];
  }): Promise<Counter> => {
    const data = await apiRequest<BackendCounter>('/counters', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return mapCounter(data);
  },

  updateCounterStatus: async (counterId: string, status: CounterStatus): Promise<Counter> => {
    const data = await apiRequest<BackendCounter>(`/counters/${counterId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    return mapCounter(data);
  },

  callNext: async (counterId: string, serviceCategory?: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(`/counters/${counterId}/call-next`, {
      method: 'POST',
      body: serviceCategory ? JSON.stringify({ service_category: serviceCategory }) : undefined,
    });
    return mapToken(data);
  },

  callNextInCategory: async (
    venueId: string,
    serviceCategory: string,
    counterId?: string
  ): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(
      `/venues/${venueId}/queues/${encodeURIComponent(serviceCategory)}/call-next`,
      {
        method: 'POST',
        body: counterId ? JSON.stringify({ counter_id: counterId }) : undefined,
      }
    );
    return mapToken(data);
  },

  recallAtCounter: async (counterId: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(`/counters/${counterId}/recall`, {
      method: 'POST',
    });
    return mapToken(data);
  },

  completeCounter: async (counterId: string): Promise<Counter> => {
    const data = await apiRequest<BackendCounter>(`/counters/${counterId}/complete`, {
      method: 'POST',
    });
    return mapCounter(data);
  },

  skipAtCounter: async (counterId: string): Promise<Counter> => {
    const data = await apiRequest<BackendCounter>(`/counters/${counterId}/skip`, {
      method: 'POST',
    });
    return mapCounter(data);
  },

  getTokens: async (venueId: string): Promise<QueueToken[]> => {
    const data = await apiRequest<BackendToken[]>(`/venues/${venueId}/tokens`);
    return data.map(mapToken);
  },

  getToken: async (identifier: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(`/tokens/${encodeURIComponent(identifier)}`);
    return mapToken(data);
  },

  issueToken: async (payload: CreateTokenApiPayload): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>('/tokens', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return mapToken(data);
  },

  recallToken: async (tokenIdentifier: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(
      `/tokens/${encodeURIComponent(tokenIdentifier)}/recall`,
      { method: 'POST' }
    );
    return mapToken(data);
  },

  completeToken: async (tokenIdentifier: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(
      `/tokens/${encodeURIComponent(tokenIdentifier)}/complete`,
      { method: 'POST' }
    );
    return mapToken(data);
  },

  skipToken: async (tokenIdentifier: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(
      `/tokens/${encodeURIComponent(tokenIdentifier)}/skip`,
      { method: 'POST' }
    );
    return mapToken(data);
  },

  updateTokenStatus: async (
    tokenIdentifier: string,
    status: TokenStatus,
    counterId?: string
  ): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(
      `/tokens/${encodeURIComponent(tokenIdentifier)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, counter_id: counterId }),
      }
    );
    return mapToken(data);
  },

  cancelToken: async (tokenIdentifier: string): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(
      `/tokens/${encodeURIComponent(tokenIdentifier)}/cancel`,
      { method: 'POST' }
    );
    return mapToken(data);
  },

  updateToken: async (
    tokenIdentifier: string,
    patch: { priority?: PriorityLevel; notes?: string; service_category?: string }
  ): Promise<QueueToken> => {
    const data = await apiRequest<BackendToken>(`/tokens/${encodeURIComponent(tokenIdentifier)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return mapToken(data);
  },
};
