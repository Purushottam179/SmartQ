import {
  ExtensionDispatchPreview,
  NotificationChannelInfo,
  NotificationSeverity,
  TokenTrackingSnapshot,
  VisitorNotification,
} from '../types';
import { apiRequest } from './apiClient';
import { BackendToken, mapToken } from './queueService';

export interface BackendVisitorNotification {
  id: number;
  token_id: string;
  venue_id: string;
  event_type: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  channel: string;
  is_read: boolean;
  created_at: string;
}

interface BackendNotificationChannel {
  channel: NotificationChannelInfo['channel'];
  label: string;
  enabled: boolean;
  is_future_extension: boolean;
  status: string;
  description: string;
}

interface BackendTokenTrackingResponse {
  token: BackendToken;
  venue_id: string;
  venue_name: string;
  venue_location: string;
  people_ahead: number;
  turn_approaching: boolean;
  approaching_threshold_positions: number;
  currently_serving_token: string | null;
  currently_serving_counter: string | null;
  notifications: BackendVisitorNotification[];
  unread_count: number;
  channels: BackendNotificationChannel[];
}

interface BackendExtensionPreviewResponse {
  channel: 'sms' | 'whatsapp';
  enabled: boolean;
  status: string;
  recipient_hint: string;
  rendered_message: string;
  note: string;
}

export function mapVisitorNotification(
  raw: BackendVisitorNotification
): VisitorNotification {
  return {
    id: raw.id,
    tokenId: raw.token_id,
    venueId: raw.venue_id,
    eventType: raw.event_type,
    severity: raw.severity,
    title: raw.title,
    message: raw.message,
    channel: raw.channel,
    isRead: raw.is_read,
    createdAt: raw.created_at,
  };
}

function mapChannel(raw: BackendNotificationChannel): NotificationChannelInfo {
  return {
    channel: raw.channel,
    label: raw.label,
    enabled: raw.enabled,
    isFutureExtension: raw.is_future_extension,
    status: raw.status,
    description: raw.description,
  };
}

export function mapTrackingSnapshot(
  raw: BackendTokenTrackingResponse
): TokenTrackingSnapshot {
  return {
    token: mapToken(raw.token),
    venueId: raw.venue_id,
    venueName: raw.venue_name,
    venueLocation: raw.venue_location,
    peopleAhead: raw.people_ahead,
    turnApproaching: raw.turn_approaching,
    approachingThresholdPositions: raw.approaching_threshold_positions,
    currentlyServingToken: raw.currently_serving_token,
    currentlyServingCounter: raw.currently_serving_counter,
    notifications: raw.notifications.map(mapVisitorNotification),
    unreadCount: raw.unread_count,
    channels: raw.channels.map(mapChannel),
  };
}

export type BrowserPermissionState = NotificationPermission | 'unsupported';

export function getBrowserPermissionState(): BrowserPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function triggerBrowserNotification(
  title: string,
  body: string,
  tag?: string
): boolean {
  if (
    typeof window === 'undefined' ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return false;
  }
  try {
    const note = new Notification(title, {
      body,
      tag: tag ?? `smartq-${Date.now()}`,
      requireInteraction: false,
    });
    window.setTimeout(() => note.close(), 7000);
    return true;
  } catch {
    return false;
  }
}

export function playVisitorAlertTone(
  kind: 'approaching' | 'called' | 'completed' = 'called'
): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const notes =
      kind === 'called'
        ? [587.33, 880, 1174.66]
        : kind === 'completed'
          ? [523.25, 659.25, 783.99]
          : [523.25, 659.25];
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.38);
    });
  } catch {
    // Browser autoplay guard
  }
}

export const notificationService = {
  trackToken: async (tokenIdentifier: string): Promise<TokenTrackingSnapshot> => {
    const raw = await apiRequest<BackendTokenTrackingResponse>(
      `/tokens/${encodeURIComponent(tokenIdentifier.trim())}/track`
    );
    return mapTrackingSnapshot(raw);
  },

  listTokenNotifications: async (
    tokenIdentifier: string
  ): Promise<VisitorNotification[]> => {
    const raw = await apiRequest<BackendVisitorNotification[]>(
      `/tokens/${encodeURIComponent(tokenIdentifier.trim())}/notifications`
    );
    return raw.map(mapVisitorNotification);
  },

  markAllRead: async (
    tokenIdentifier: string
  ): Promise<{ token_id: string; marked_count: number }> => {
    return apiRequest<{ token_id: string; marked_count: number }>(
      `/tokens/${encodeURIComponent(tokenIdentifier.trim())}/notifications/read-all`,
      { method: 'POST' }
    );
  },

  getChannels: async (): Promise<NotificationChannelInfo[]> => {
    const raw = await apiRequest<BackendNotificationChannel[]>('/notifications/channels');
    return raw.map(mapChannel);
  },

  previewExtensionDispatch: async (
    tokenId: string,
    channel: 'sms' | 'whatsapp'
  ): Promise<ExtensionDispatchPreview> => {
    const raw = await apiRequest<BackendExtensionPreviewResponse>(
      '/notifications/extensions/preview',
      {
        method: 'POST',
        body: JSON.stringify({ token_id: tokenId, channel }),
      }
    );
    return {
      channel: raw.channel,
      enabled: raw.enabled,
      status: raw.status,
      recipientHint: raw.recipient_hint,
      renderedMessage: raw.rendered_message,
      note: raw.note,
    };
  },
};
