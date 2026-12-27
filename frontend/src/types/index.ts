export type DomainType = 'hospital' | 'bank' | 'railway' | 'government';

export type NavigationTab =
  | 'dashboard'
  | 'live-queue'
  | 'token-generation'
  | 'track-token'
  | 'counters'
  | 'visitors'
  | 'analytics'
  | 'iot'
  | 'ai-copilot'
  | 'settings'
  | 'users'
  | 'display-board';

export type UserRole = 'super_admin' | 'queue_manager' | 'counter_operator';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  role: UserRole;
  assignedCounterId: string | null;
  isActive: boolean;
  permissions: string[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthSessionResult {
  accessToken: string;
  expiresAt: string;
  user: AuthUser;
}

export type PriorityLevel = 'emergency' | 'priority' | 'standard';

export type TokenStatus =
  | 'Waiting'
  | 'Called'
  | 'Serving'
  | 'Completed'
  | 'Skipped'
  | 'Cancelled';

export type CounterStatus = 'online' | 'paused' | 'offline';

export type CongestionLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type CheckInSource = 'kiosk' | 'mobile' | 'reception' | 'walk-in';

export interface ServiceConfig {
  code: string;
  name: string;
  prefix: string;
  avgServiceMin: number;
  slaTargetMin: number;
  stages: number;
}

export interface Venue {
  id: string;
  code: string;
  name: string;
  shortName: string;
  domain: DomainType;
  location: string;
  slaWaitMinutes: number;
  maxZoneCapacity: number;
  totalVisitorsToday: number;
  yesterdayVisitors: number;
  services: ServiceConfig[];
}

export interface Counter {
  id: string;
  venueId: string;
  code: string;
  name: string;
  operatorName: string;
  operatorInitials: string;
  serviceTypes: string[];
  status: CounterStatus;
  currentTokenId: string | null;
  currentTokenNumber: string | null;
  servedToday: number;
  avgHandleMin: number;
  efficiencyPct: number;
  activeSince: string;
}

export interface QueueToken {
  id: string;
  venueId: string;
  tokenNumber: string;
  visitorName: string;
  phoneMasked: string;
  serviceCategory: string;
  serviceType: string;
  priority: PriorityLevel;
  status: TokenStatus;
  source: CheckInSource;
  stage: number;
  totalStages: number;
  queuePosition: number;
  counterId: string | null;
  counterCode: string | null;
  predictedWaitMin: number;
  actualWaitMin: number | null;
  recallCount: number;
  lastRecalledAt: string | null;
  issuedAt: string;
  calledAt: string | null;
  completedAt: string | null;
  notes?: string;
}

export interface ServiceQueueSnapshot {
  serviceCode: string;
  serviceCategory: string;
  waitingCount: number;
  activeCountersCount: number;
  averageWaitMin: number;
  currentlyServing: QueueToken[];
  waitingTokens: QueueToken[];
}

export interface CallAnnouncement {
  id: string;
  eventType: 'called' | 'recalled';
  tokenNumber: string;
  visitorName: string;
  serviceCategory: string;
  counterCode: string;
  recallCount: number;
  timestamp: string;
}

export type SensorStatus = 'Online' | 'Offline' | 'Error';

export type SensorSourceMode = 'simulation' | 'hardware';

export interface IoTNode {
  id: string;
  deviceId: string;
  venueId: string;
  zoneName: string;
  zoneId: string;
  sensorType: string;
  sourceMode: SensorSourceMode;
  status: SensorStatus;
  errorMessage?: string | null;
  irInCount: number;
  irOutCount: number;
  netOccupancy: number;
  arrivalRatePer5Min: number;
  ultrasonicDistanceCm: number;
  laneOccupied: boolean;
  queueDensityPct: number;
  rssiDbm: number;
  firmwareVersion: string;
  uptimeHours: number;
  lastHeartbeat: string;
}

export interface SensorEventLog {
  id: number;
  venueId: string;
  deviceId: string;
  sensorType: string;
  sourceMode: SensorSourceMode;
  eventType: string;
  status: SensorStatus;
  inDelta: number;
  outDelta: number;
  occupancyAfter: number;
  ultrasonicDistanceCm: number;
  queueDensityPct: number;
  message?: string | null;
  recordedAt: string;
}

export interface SimulatorStatus {
  mode: SensorSourceMode;
  running: boolean;
  intervalSec: number;
  totalSimulatedEvents: number;
  lastTickAt: string | null;
}

export interface MqttBridgeStatus {
  enabled: boolean;
  connected: boolean;
  brokerHost: string;
  brokerPort: number;
  subscribedTopic: string;
  messagesReceived: number;
  validationErrors: number;
  lastMessageAt: string | null;
  lastError: string | null;
}

export interface MLPredictionData {
  venueId: string;
  predictedWaitMin: number;
  actualAvgWaitMin: number;
  mlModelEstimateMin: number;
  baselineWaitMin: number;
  uncertaintyMarginMin: number;
  confidenceIntervalMin: [number, number];
  confidencePct: number;
  congestionLevel: string;
  modelStatus: 'experimental' | 'calibrated';
  isExperimental: boolean;
  predictionMethod: string;
  modelName: string;
  realSamplesCount: number;
  minRealSamplesRequired: number;
  maeMinutes: number | null;
  rmseMinutes: number | null;
  r2Score: number | null;
  statusNote: string;
}

export type RecommendationActionType =
  | 'activate_counter'
  | 'assign_compatible_token'
  | 'prioritize_long_wait'
  | 'rebalance_notice';

export interface CounterOptimizationMetric {
  counterId: string;
  counterCode: string;
  counterName: string;
  operatorName: string;
  status: string;
  serviceTypes: string[];
  currentTokenNumber: string | null;
  servedToday: number;
  compatibleWaitingCount: number;
  allocatedLoadCount: number;
  utilizationPct: number;
  isCongested: boolean;
  isInactive: boolean;
  inactiveReason: string | null;
}

export interface LongWaitTokenAlert {
  tokenId: string;
  visitorName: string;
  serviceCategory: string;
  serviceCode: string;
  priority: string;
  queuePosition: number;
  elapsedWaitMin: number;
  estimatedWaitMin: number;
  slaTargetMin: number;
  excessMin: number;
  severity: CongestionLevel;
}

export interface DistributionProposal {
  tokenId: string;
  visitorName: string;
  serviceCategory: string;
  serviceCode: string;
  priority: string;
  queuePosition: number;
  recommendedCounterId: string;
  recommendedCounterCode: string;
  reason: string;
}

export interface OptimizationRecommendation {
  id: string;
  actionType: RecommendationActionType;
  severity: CongestionLevel;
  title: string;
  message: string;
  targetCounterId: string | null;
  targetCounterCode: string | null;
  targetTokenId: string | null;
  serviceCode: string | null;
  requiresConfirmation: boolean;
}

export interface OptimizationReportData {
  venueId: string;
  congestionLevel: CongestionLevel;
  congestionScore: number;
  overallUtilizationPct: number;
  waitingTotal: number;
  onlineCounters: number;
  totalCounters: number;
  inactiveCountersCount: number;
  congestedCountersCount: number;
  autoApplyEnabled: boolean;
  counterMetrics: CounterOptimizationMetric[];
  longWaitingTokens: LongWaitTokenAlert[];
  proposedDistributions: DistributionProposal[];
  recommendations: OptimizationRecommendation[];
}

export interface ApplyRecommendationInput {
  actionType: RecommendationActionType;
  targetCounterId?: string | null;
  targetTokenId?: string | null;
  serviceCode?: string | null;
  callNextAfterActivate?: boolean;
}

export interface MLModelStatusData {
  modelName: string;
  modelMaturity: 'experimental' | 'calibrated';
  isExperimental: boolean;
  dataRegime: string;
  realSamplesCount: number;
  minRealSamplesRequired: number;
  totalTrainingRows: number;
  maeMinutes: number | null;
  rmseMinutes: number | null;
  r2Score: number | null;
  surgeAccuracyPct: number | null;
  trainedAt: string | null;
}

export interface SurgeAlert {
  id: string;
  venueId: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  recommendedAction: string;
  suggestedCounterId?: string;
  timestamp: string;
  resolved: boolean;
}

export interface VenueAnalytics {
  hourlyLabels: string[];
  irFootfall: number[];
  digitalTokens: number[];
  predictedWaitTrend: number[];
  actualWaitTrend: number[];
  serviceDistribution: { label: string; count: number; color: string }[];
  slaCompliancePct: number;
  throughputPerHour: number;
  noShowRatePct: number;
  mlMetrics: {
    modelName: string;
    maeMinutes: number;
    r2Score: number;
    surgeAccuracyPct: number;
    lastTrained: string;
  };
}

export type AnalyticsRangePreset = 'today' | '7d' | '30d' | 'custom';

export interface DailyVisitorMetric {
  date: string;
  label: string;
  visitors: number;
  completed: number;
  cancelled: number;
  irEntries: number;
  avgWaitMin: number;
  avgServiceMin: number;
}

export interface WeeklyVisitorMetric {
  weekKey: string;
  label: string;
  visitors: number;
  completed: number;
  cancelled: number;
  avgWaitMin: number;
}

export interface PeakHourMetric {
  hour: number;
  label: string;
  visitors: number;
  irEntries: number;
  isPeak: boolean;
}

export interface CounterUtilizationMetric {
  counterId: string;
  counterCode: string;
  counterName: string;
  status: string;
  tokensHandled: number;
  completedTokens: number;
  skippedTokens: number;
  avgServiceMin: number;
  utilizationPct: number;
}

export interface CongestionHistoryPoint {
  label: string;
  congestionScore: number;
  congestionLevel: CongestionLevel;
  peakDensityPct: number;
  queueDepth: number;
}

export interface CategoryPerformanceMetric {
  serviceCode: string;
  serviceCategory: string;
  totalTokens: number;
  completedTokens: number;
  cancelledTokens: number;
  avgWaitMin: number;
  avgServiceMin: number;
  slaCompliancePct: number;
}

export interface AnalyticsDashboardData {
  venueId: string;
  venueName: string;
  rangePreset: AnalyticsRangePreset;
  startDate: string;
  endDate: string;
  generatedAt: string;
  totalVisitorsInRange: number;
  visitorsToday: number;
  visitorsThisWeek: number;
  avgVisitorsPerDay: number;
  averageWaitMin: number;
  averageServiceMin: number;
  peakHourLabel: string;
  peakHourVisitors: number;
  overallCounterUtilizationPct: number;
  completedTokens: number;
  cancelledTokens: number;
  skippedTokens: number;
  waitingTokens: number;
  servingTokens: number;
  completionRatePct: number;
  cancellationRatePct: number;
  slaCompliancePct: number;
  serviceLogSamples: number;
  visitorsPerDay: DailyVisitorMetric[];
  visitorsPerWeek: WeeklyVisitorMetric[];
  peakVisitingHours: PeakHourMetric[];
  counterUtilization: CounterUtilizationMetric[];
  congestionHistory: CongestionHistoryPoint[];
  categoryBreakdown: Record<string, number>;
  statusBreakdown: Record<string, number>;
  categoryPerformance: CategoryPerformanceMetric[];
}

export interface MqttLogEntry {
  id: string;
  venueId: string;
  topic: string;
  deviceId: string;
  irDeltaIn: number;
  irDeltaOut: number;
  netOccupancy: number;
  ultrasonicCm: number;
  densityPct: number;
  timestamp: string;
}

export type NotificationSeverity = 'info' | 'warning' | 'success';

export type NotificationChannelKind = 'in_app' | 'browser_push' | 'sms' | 'whatsapp';

export interface VisitorNotification {
  id: number;
  tokenId: string;
  venueId: string;
  eventType: string;
  severity: NotificationSeverity;
  title: string;
  message: string;
  channel: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationChannelInfo {
  channel: NotificationChannelKind;
  label: string;
  enabled: boolean;
  isFutureExtension: boolean;
  status: string;
  description: string;
}

export interface TokenTrackingSnapshot {
  token: QueueToken;
  venueId: string;
  venueName: string;
  venueLocation: string;
  peopleAhead: number;
  turnApproaching: boolean;
  approachingThresholdPositions: number;
  currentlyServingToken: string | null;
  currentlyServingCounter: string | null;
  notifications: VisitorNotification[];
  unreadCount: number;
  channels: NotificationChannelInfo[];
}

export interface ExtensionDispatchPreview {
  channel: 'sms' | 'whatsapp';
  enabled: boolean;
  status: string;
  recipientHint: string;
  renderedMessage: string;
  note: string;
}

export interface AdminSettingsState {
  autoRoutingEnabled: boolean;
  mlWaitPredictionEnabled: boolean;
  priorityWeightingMultiplier: number;
  surgeThresholdPct: number;
  slaWarningRatioPct: number;
  audioAnnouncementsEnabled: boolean;
  browserNotificationsEnabled: boolean;
  turnApproachingPositions: number;
  smsExtensionEnabled: boolean;
  whatsappExtensionEnabled: boolean;
  kioskQrEnabled: boolean;
  mqttBrokerUrl: string;
  mqttTopicPrefix: string;
  telemetryIntervalSec: number;
  pollingIntervalSec: number;
  autoScaleSuggestionEnabled: boolean;
  aiInsightsEnabled: boolean;
  aiVisitorSupportEnabled: boolean;
}

export interface AIStatusData {
  configured: boolean;
  provider: string;
  model: string;
  endpointReady: boolean;
  capabilities: string[];
  note: string;
}

export interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIContextSnapshot {
  venueId: string;
  venueName: string;
  waitingCount: number;
  activeCounters: number;
  totalCounters: number;
  predictedWaitMin: number;
  actualAvgWaitMin: number;
  congestionLevel: string;
  netOccupancy: number;
  trackedTokenId: string | null;
  trackedTokenStatus: string | null;
}

export interface AIChatResponse {
  answer: string;
  provider: 'gemini' | 'local_fallback';
  model: string;
  mode: 'operations_insights' | 'visitor_support';
  configured: boolean;
  fallbackReason: string | null;
  generatedAt: string;
  contextSnapshot: AIContextSnapshot;
  suggestedPrompts: string[];
}
