import {
  AdminSettingsState,
  OptimizationReportData,
  Venue,
  VenueAnalytics,
} from '../types';

export const DEFAULT_ADMIN_SETTINGS: AdminSettingsState = {
  autoRoutingEnabled: true,
  mlWaitPredictionEnabled: true,
  priorityWeightingMultiplier: 2.0,
  surgeThresholdPct: 75,
  slaWarningRatioPct: 85,
  audioAnnouncementsEnabled: true,
  browserNotificationsEnabled: true,
  turnApproachingPositions: 2,
  smsExtensionEnabled: false,
  whatsappExtensionEnabled: false,
  kioskQrEnabled: true,
  mqttBrokerUrl: 'mqtt://127.0.0.1:1883',
  mqttTopicPrefix: 'smartq',
  telemetryIntervalSec: 3,
  pollingIntervalSec: 4,
  autoScaleSuggestionEnabled: true,
  aiInsightsEnabled: true,
  aiVisitorSupportEnabled: true,
};

export const EMPTY_VENUE_PLACEHOLDER: Venue = {
  id: 'venue-hub',
  code: 'loading',
  name: 'Loading SmartQ Venue...',
  shortName: 'SmartQ Venue',
  domain: 'government',
  location: 'Connecting to backend API',
  slaWaitMinutes: 15,
  maxZoneCapacity: 80,
  totalVisitorsToday: 0,
  yesterdayVisitors: 0,
  services: [],
};

export const EMPTY_VENUE_ANALYTICS: VenueAnalytics = {
  hourlyLabels: [],
  irFootfall: [],
  digitalTokens: [],
  predictedWaitTrend: [],
  actualWaitTrend: [],
  serviceDistribution: [],
  slaCompliancePct: 0,
  throughputPerHour: 0,
  noShowRatePct: 0,
  mlMetrics: {
    modelName: 'Pending backend sync',
    maeMinutes: 0,
    r2Score: 0,
    surgeAccuracyPct: 0,
    lastTrained: '—',
  },
};

export function createEmptyOptimizationReport(venueId: string): OptimizationReportData {
  return {
    venueId,
    congestionLevel: 'Low',
    congestionScore: 0,
    overallUtilizationPct: 0,
    waitingTotal: 0,
    onlineCounters: 0,
    totalCounters: 0,
    inactiveCountersCount: 0,
    congestedCountersCount: 0,
    autoApplyEnabled: false,
    counterMetrics: [],
    longWaitingTokens: [],
    proposedDistributions: [],
    recommendations: [],
  };
}
