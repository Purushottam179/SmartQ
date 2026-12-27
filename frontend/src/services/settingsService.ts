import { AdminSettingsState } from '../types';
import { apiRequest } from './apiClient';

interface BackendVenueSettings {
  auto_routing_enabled: boolean;
  ml_wait_prediction_enabled: boolean;
  priority_weighting_multiplier: number;
  surge_threshold_pct: number;
  sla_warning_ratio_pct: number;
  audio_announcements_enabled: boolean;
  browser_notifications_enabled: boolean;
  turn_approaching_positions: number;
  sms_extension_enabled: boolean;
  whatsapp_extension_enabled: boolean;
  kiosk_qr_enabled: boolean;
  mqtt_broker_url: string;
  mqtt_topic_prefix: string;
  telemetry_interval_sec: number;
  polling_interval_sec: number;
  auto_scale_suggestion_enabled: boolean;
  ai_insights_enabled: boolean;
  ai_visitor_support_enabled: boolean;
}

function mapSettingsFromBackend(raw: BackendVenueSettings): AdminSettingsState {
  return {
    autoRoutingEnabled: raw.auto_routing_enabled,
    mlWaitPredictionEnabled: raw.ml_wait_prediction_enabled,
    priorityWeightingMultiplier: raw.priority_weighting_multiplier,
    surgeThresholdPct: raw.surge_threshold_pct,
    slaWarningRatioPct: raw.sla_warning_ratio_pct,
    audioAnnouncementsEnabled: raw.audio_announcements_enabled,
    browserNotificationsEnabled: raw.browser_notifications_enabled,
    turnApproachingPositions: raw.turn_approaching_positions,
    smsExtensionEnabled: raw.sms_extension_enabled,
    whatsappExtensionEnabled: raw.whatsapp_extension_enabled,
    kioskQrEnabled: raw.kiosk_qr_enabled,
    mqttBrokerUrl: raw.mqtt_broker_url,
    mqttTopicPrefix: raw.mqtt_topic_prefix,
    telemetryIntervalSec: raw.telemetry_interval_sec,
    pollingIntervalSec: raw.polling_interval_sec,
    autoScaleSuggestionEnabled: raw.auto_scale_suggestion_enabled,
    aiInsightsEnabled: raw.ai_insights_enabled,
    aiVisitorSupportEnabled: raw.ai_visitor_support_enabled,
  };
}

function mapSettingsToBackend(patch: Partial<AdminSettingsState>): Partial<BackendVenueSettings> {
  const payload: Partial<BackendVenueSettings> = {};
  if (patch.autoRoutingEnabled !== undefined) payload.auto_routing_enabled = patch.autoRoutingEnabled;
  if (patch.mlWaitPredictionEnabled !== undefined) payload.ml_wait_prediction_enabled = patch.mlWaitPredictionEnabled;
  if (patch.priorityWeightingMultiplier !== undefined) payload.priority_weighting_multiplier = patch.priorityWeightingMultiplier;
  if (patch.surgeThresholdPct !== undefined) payload.surge_threshold_pct = patch.surgeThresholdPct;
  if (patch.slaWarningRatioPct !== undefined) payload.sla_warning_ratio_pct = patch.slaWarningRatioPct;
  if (patch.audioAnnouncementsEnabled !== undefined) payload.audio_announcements_enabled = patch.audioAnnouncementsEnabled;
  if (patch.browserNotificationsEnabled !== undefined) payload.browser_notifications_enabled = patch.browserNotificationsEnabled;
  if (patch.turnApproachingPositions !== undefined) payload.turn_approaching_positions = patch.turnApproachingPositions;
  if (patch.smsExtensionEnabled !== undefined) payload.sms_extension_enabled = patch.smsExtensionEnabled;
  if (patch.whatsappExtensionEnabled !== undefined) payload.whatsapp_extension_enabled = patch.whatsappExtensionEnabled;
  if (patch.kioskQrEnabled !== undefined) payload.kiosk_qr_enabled = patch.kioskQrEnabled;
  if (patch.mqttBrokerUrl !== undefined) payload.mqtt_broker_url = patch.mqttBrokerUrl;
  if (patch.mqttTopicPrefix !== undefined) payload.mqtt_topic_prefix = patch.mqttTopicPrefix;
  if (patch.telemetryIntervalSec !== undefined) payload.telemetry_interval_sec = patch.telemetryIntervalSec;
  if (patch.pollingIntervalSec !== undefined) payload.polling_interval_sec = patch.pollingIntervalSec;
  if (patch.autoScaleSuggestionEnabled !== undefined) payload.auto_scale_suggestion_enabled = patch.autoScaleSuggestionEnabled;
  if (patch.aiInsightsEnabled !== undefined) payload.ai_insights_enabled = patch.aiInsightsEnabled;
  if (patch.aiVisitorSupportEnabled !== undefined) payload.ai_visitor_support_enabled = patch.aiVisitorSupportEnabled;
  return payload;
}

export const settingsService = {
  getSettings: async (venueId: string): Promise<AdminSettingsState> => {
    const raw = await apiRequest<BackendVenueSettings>(
      `/venues/${encodeURIComponent(venueId)}/settings`
    );
    return mapSettingsFromBackend(raw);
  },

  updateSettings: async (
    venueId: string,
    patch: Partial<AdminSettingsState>
  ): Promise<AdminSettingsState> => {
    const raw = await apiRequest<BackendVenueSettings>(
      `/venues/${encodeURIComponent(venueId)}/settings`,
      {
        method: 'PUT',
        body: JSON.stringify(mapSettingsToBackend(patch)),
      }
    );
    return mapSettingsFromBackend(raw);
  },
};
