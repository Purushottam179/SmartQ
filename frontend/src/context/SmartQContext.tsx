import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createEmptyOptimizationReport,
  DEFAULT_ADMIN_SETTINGS,
  EMPTY_VENUE_ANALYTICS,
  EMPTY_VENUE_PLACEHOLDER,
} from '../constants/defaults';
import { usePolling } from '../hooks/usePolling';
import {
  clearStoredAuthToken,
  getStoredAuthToken,
  setUnauthorizedHandler,
} from '../services/apiClient';
import { authService, defaultTabForRole } from '../services/authService';
import {
  BackendIoTNode,
  BackendSensorEventLog,
  BackendSimulatorStatus,
  iotService,
  mapIoTNode,
  mapSensorLog,
  mapSimulatorStatus,
} from '../services/iotService';
import { mlService } from '../services/mlService';
import {
  BackendVisitorNotification,
  mapVisitorNotification,
  triggerBrowserNotification,
} from '../services/notificationService';
import { optimizationService } from '../services/optimizationService';
import {
  BackendCounter,
  BackendServiceQueueSnapshot,
  BackendToken,
  mapCounter,
  mapServiceQueueSnapshot,
  mapToken,
  queueService,
} from '../services/queueService';
import { settingsService } from '../services/settingsService';
import {
  AdminSettingsState,
  ApplyRecommendationInput,
  AuthUser,
  CallAnnouncement,
  CheckInSource,
  CongestionLevel,
  Counter,
  CounterStatus,
  IoTNode,
  MLModelStatusData,
  MLPredictionData,
  MqttBridgeStatus,
  MqttLogEntry,
  NavigationTab,
  OptimizationReportData,
  PriorityLevel,
  QueueToken,
  SensorEventLog,
  SensorSourceMode,
  SensorStatus,
  ServiceQueueSnapshot,
  SimulatorStatus,
  SurgeAlert,
  TokenStatus,
  Venue,
  VenueAnalytics,
  VisitorNotification,
} from '../types';

export interface IssueTokenInput {
  visitorName: string;
  phoneMasked?: string;
  serviceType: string;
  priority: PriorityLevel;
  source: CheckInSource;
  notes?: string;
  tokenId?: string;
}

export interface CreateCounterInput {
  code: string;
  name: string;
  operatorName: string;
  serviceTypes: string[];
}

export interface DashboardMetrics {
  totalVisitorsToday: number;
  yesterdayVisitors: number;
  waitingVisitors: number;
  priorityWaitingCount: number;
  currentlyServingTokens: QueueToken[];
  primaryServingToken: QueueToken | null;
  averageWaitMin: number;
  activeCounters: number;
  totalCounters: number;
  congestionLevel: CongestionLevel;
  peakDensityPct: number;
  netPhysicalOccupancy: number;
  totalEntriesToday: number;
  totalExitsToday: number;
  onlineSensors: number;
  offlineSensors: number;
  errorSensors: number;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'info' | 'warning' | 'error';
}

interface WsQueueEventMessage {
  event: string;
  venue_id: string;
  total_visitors_today?: number;
  token?: BackendToken | null;
  counter?: BackendCounter | null;
  tokens?: BackendToken[];
  counters?: BackendCounter[];
  queues?: BackendServiceQueueSnapshot[];
  nodes?: BackendIoTNode[];
  sensor_logs?: BackendSensorEventLog[];
  simulator?: BackendSimulatorStatus;
  notifications?: BackendVisitorNotification[];
  timestamp?: string;
}

interface SmartQContextValue {
  currentUser: AuthUser | null;
  authLoading: boolean;
  publicGuestMode: 'kiosk' | null;
  setPublicGuestMode: (mode: 'kiosk' | null) => void;
  loginWithCredentials: (username: string, password: string) => Promise<void>;
  bootstrapInitialAdmin: (payload: {
    username: string;
    fullName: string;
    email?: string;
    password: string;
  }) => Promise<void>;
  logoutSession: () => Promise<void>;
  venues: Venue[];
  activeVenue: Venue;
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  isTvFullScreen: boolean;
  setIsTvFullScreen: (value: boolean) => void;
  isTrackFullScreen: boolean;
  setIsTrackFullScreen: (value: boolean) => void;
  trackedTokenNumber: string;
  setTrackedTokenNumber: (tokenNumber: string) => void;
  openTokenTracker: (tokenNumber?: string, standalone?: boolean) => void;
  venueNotifications: VisitorNotification[];
  setActiveVenueId: (venueId: string) => void;
  counters: Counter[];
  tokens: QueueToken[];
  serviceQueues: ServiceQueueSnapshot[];
  iotNodes: IoTNode[];
  sensorLogs: SensorEventLog[];
  simulatorStatus: SimulatorStatus;
  mqttStatus: MqttBridgeStatus;
  mlPrediction: MLPredictionData | null;
  mlStatus: MLModelStatusData | null;
  retrainMlModels: () => Promise<void>;
  optimizationReport: OptimizationReportData;
  applyingRecommendationId: string | null;
  applyOptimizationAction: (
    recommendationId: string,
    payload: ApplyRecommendationInput
  ) => Promise<void>;
  mqttFeed: MqttLogEntry[];
  alerts: SurgeAlert[];
  analytics: VenueAnalytics;
  metrics: DashboardMetrics;
  settings: AdminSettingsState;
  backendConnected: boolean;
  venueLoading: boolean;
  wsConnected: boolean;
  latestAnnouncement: CallAnnouncement | null;
  dismissAnnouncement: () => void;
  liveSimulation: boolean;
  setLiveSimulation: (value: boolean) => void;
  lastUpdatedAt: string;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (title: string, description?: string, variant?: ToastMessage['variant']) => void;
  refreshData: () => Promise<void>;
  issueToken: (input: IssueTokenInput) => Promise<QueueToken>;
  callNextToken: (counterId: string, serviceCategory?: string) => Promise<QueueToken | null>;
  callNextInCategory: (serviceCategory: string, counterId?: string) => Promise<QueueToken | null>;
  recallCounterToken: (counterId: string) => Promise<QueueToken | null>;
  recallToken: (tokenIdentifier: string) => Promise<QueueToken | null>;
  completeCounterToken: (counterId: string) => Promise<void>;
  completeToken: (tokenIdentifier: string) => Promise<void>;
  skipCounterToken: (counterId: string) => Promise<void>;
  skipToken: (tokenIdentifier: string) => Promise<void>;
  cancelToken: (tokenIdentifier: string) => Promise<void>;
  updateTokenStatus: (tokenIdentifier: string, status: TokenStatus) => Promise<void>;
  transferTokenStage: (tokenIdentifier: string, nextServiceType: string) => Promise<void>;
  updateTokenPriority: (tokenIdentifier: string, priority: PriorityLevel) => Promise<void>;
  updateTokenNotes: (tokenIdentifier: string, notes: string) => Promise<void>;
  toggleCounterStatus: (counterId: string, status: CounterStatus) => Promise<void>;
  addCounter: (input: CreateCounterInput) => Promise<void>;
  configureSimulator: (patch: {
    mode?: SensorSourceMode;
    running?: boolean;
    intervalSec?: number;
  }) => Promise<void>;
  triggerSimulatorTick: () => Promise<void>;
  sendSensorAction: (
    deviceId: string,
    action: 'entry' | 'exit' | 'status' | 'surge' | 'reset',
    options?: { count?: number; status?: SensorStatus; errorMessage?: string }
  ) => Promise<void>;
  triggerCrowdSurge: () => void;
  normalizeSensors: () => void;
  resolveAlert: (alertId: string) => void;
  updateSettings: (patch: Partial<AdminSettingsState>) => Promise<void>;
  updateVenueConfig: (patch: Partial<Pick<Venue, 'slaWaitMinutes' | 'maxZoneCapacity'>>) => Promise<void>;
}

const SmartQContext = createContext<SmartQContextValue | null>(null);

function playSoftCallChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(587.33, now, 0.18);
    playTone(880.0, now + 0.16, 0.24);
  } catch {
    // Ignore audio context restrictions
  }
}

export const SmartQProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialSearchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialTvMode = initialSearchParams?.get('mode') === 'tv';
  const initialTrackMode = initialSearchParams?.get('mode') === 'track';
  const initialTrackToken = initialSearchParams?.get('token') ?? '';

  const [venues, setVenues] = useState<Venue[]>([]);
  const [activeVenueId, setActiveVenueId] = useState<string>('venue-hub');
  const [activeTab, setActiveTab] = useState<NavigationTab>(
    initialTvMode ? 'display-board' : initialTrackMode ? 'track-token' : 'dashboard'
  );
  const [isTvFullScreen, setIsTvFullScreen] = useState<boolean>(initialTvMode);
  const [isTrackFullScreen, setIsTrackFullScreen] = useState<boolean>(initialTrackMode);
  const [trackedTokenNumber, setTrackedTokenNumber] = useState<string>(initialTrackToken);
  const [venueNotifications, setVenueNotifications] = useState<VisitorNotification[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(() => Boolean(getStoredAuthToken()));
  const [publicGuestMode, setPublicGuestMode] = useState<'kiosk' | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [backendQueuesByVenue, setBackendQueuesByVenue] = useState<
    Record<string, ServiceQueueSnapshot[]>
  >({});
  const [iotNodes, setIotNodes] = useState<IoTNode[]>([]);
  const [sensorLogs, setSensorLogs] = useState<SensorEventLog[]>([]);
  const [simulatorStatus, setSimulatorStatus] = useState<SimulatorStatus>({
    mode: 'simulation',
    running: false,
    intervalSec: 3,
    totalSimulatedEvents: 0,
    lastTickAt: null,
  });
  const [mqttStatus, setMqttStatus] = useState<MqttBridgeStatus>({
    enabled: false,
    connected: false,
    brokerHost: '127.0.0.1',
    brokerPort: 1883,
    subscribedTopic: 'smartq/+/+/+',
    messagesReceived: 0,
    validationErrors: 0,
    lastMessageAt: null,
    lastError: null,
  });
  const [mlPrediction, setMlPrediction] = useState<MLPredictionData | null>(null);
  const [mlStatus, setMlStatus] = useState<MLModelStatusData | null>(null);
  const [backendOptimizationReport, setBackendOptimizationReport] =
    useState<OptimizationReportData | null>(null);
  const [applyingRecommendationId, setApplyingRecommendationId] = useState<string | null>(null);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Set<string>>(() => new Set());
  const [settings, setSettings] = useState<AdminSettingsState>(DEFAULT_ADMIN_SETTINGS);
  const [backendConnected, setBackendConnected] = useState<boolean>(false);
  const [venueLoading, setVenueLoading] = useState<boolean>(true);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [latestAnnouncement, setLatestAnnouncement] = useState<CallAnnouncement | null>(null);
  const [liveSimulation, setLiveSimulation] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>(new Date().toISOString());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const audioEnabledRef = useRef(settings.audioAnnouncementsEnabled);
  audioEnabledRef.current = settings.audioAnnouncementsEnabled;
  const browserNotificationsRef = useRef(settings.browserNotificationsEnabled);
  browserNotificationsRef.current = settings.browserNotificationsEnabled;
  const seenVenueNotifIdsRef = useRef<Set<number>>(new Set());
  const currentUserRef = useRef<AuthUser | null>(currentUser);
  currentUserRef.current = currentUser;

  const openTokenTracker = useCallback((tokenNumber?: string, standalone = false) => {
    if (tokenNumber && tokenNumber.trim()) {
      setTrackedTokenNumber(tokenNumber.trim().toUpperCase());
    }
    setIsTrackFullScreen(standalone);
    setActiveTab('track-token');
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissAnnouncement = useCallback(() => {
    setLatestAnnouncement(null);
  }, []);

  const notify = useCallback(
    (title: string, description?: string, variant: ToastMessage['variant'] = 'success') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, title, description, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    []
  );

  const activeVenue = useMemo(
    () => venues.find((v) => v.id === activeVenueId) ?? venues[0] ?? EMPTY_VENUE_PLACEHOLDER,
    [venues, activeVenueId]
  );

  const triggerAnnouncement = useCallback(
    (tok: QueueToken, eventType: 'called' | 'recalled') => {
      const ann: CallAnnouncement = {
        id: `ann-${Date.now()}-${tok.tokenNumber}`,
        eventType,
        tokenNumber: tok.tokenNumber,
        visitorName: tok.visitorName,
        serviceCategory: tok.serviceCategory,
        counterCode: tok.counterCode ?? 'Service Desk',
        recallCount: tok.recallCount,
        timestamp: new Date().toISOString(),
      };
      setLatestAnnouncement(ann);
      if (audioEnabledRef.current) {
        playSoftCallChime();
      }
      notify(
        eventType === 'recalled'
          ? `Recalling ${tok.tokenNumber} → ${ann.counterCode}`
          : `Calling ${tok.tokenNumber} → ${ann.counterCode}`,
        `${tok.visitorName} (${tok.serviceCategory})`,
        'info'
      );
    },
    [notify]
  );

  const syncVenueFromBackend = useCallback(
    async (venueIdToFetch: string, userOverride?: AuthUser | null) => {
      const actingUser = userOverride !== undefined ? userOverride : currentUserRef.current;

      setVenueLoading(true);
      try {
        const [fetchedVenues, fetchedCounters, fetchedQueues, fetchedSettings] =
          await Promise.all([
            queueService.getVenues(),
            queueService.getCounters(venueIdToFetch),
            queueService.getServiceQueues(venueIdToFetch),
            settingsService.getSettings(venueIdToFetch).catch(() => null),
          ]);

        let fetchedTokens: QueueToken[] = fetchedQueues.flatMap((q) => [
          ...q.currentlyServing,
          ...q.waitingTokens,
        ]);

        if (actingUser) {
          fetchedTokens = await queueService.getTokens(venueIdToFetch);
        }

        const isManagerOrAdmin =
          actingUser?.role === 'super_admin' || actingUser?.role === 'queue_manager';

        if (isManagerOrAdmin) {
          const [
            fetchedNodes,
            fetchedLogs,
            fetchedSim,
            fetchedMqtt,
            fetchedMlPred,
            fetchedMlStatus,
            fetchedOptimization,
          ] = await Promise.all([
            iotService.getNodesByVenue(venueIdToFetch),
            iotService.getLogsByVenue(venueIdToFetch, 30),
            iotService.getSimulatorStatus(),
            iotService.getMqttStatus(),
            mlService.getVenuePrediction(venueIdToFetch),
            mlService.getStatus(),
            optimizationService.getReport(venueIdToFetch).catch(() => null),
          ]);

          setIotNodes((prev) => [
            ...prev.filter((n) => n.venueId !== venueIdToFetch),
            ...fetchedNodes,
          ]);
          setSensorLogs((prev) =>
            [...fetchedLogs, ...prev.filter((l) => l.venueId !== venueIdToFetch)].slice(0, 60)
          );
          setSimulatorStatus(fetchedSim);
          setMqttStatus(fetchedMqtt);
          setMlPrediction(fetchedMlPred);
          setMlStatus(fetchedMlStatus);
          if (fetchedOptimization) {
            setBackendOptimizationReport(fetchedOptimization);
          }
          setLiveSimulation(fetchedSim.running && fetchedSim.mode === 'simulation');
        }

        if (fetchedSettings) {
          setSettings(fetchedSettings);
        }
        setVenues(fetchedVenues);
        setCounters((prev) => [
          ...prev.filter((c) => c.venueId !== venueIdToFetch),
          ...fetchedCounters,
        ]);
        setTokens((prev) => [
          ...prev.filter((t) => t.venueId !== venueIdToFetch),
          ...fetchedTokens,
        ]);
        setBackendQueuesByVenue((prev) => ({
          ...prev,
          [venueIdToFetch]: fetchedQueues,
        }));
        setBackendConnected(true);
        setLastUpdatedAt(new Date().toISOString());
      } catch {
        setBackendConnected(false);
      } finally {
        setVenueLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
      notify(
        'Session Expired',
        'Please sign in again to access protected SmartQ controls.',
        'warning'
      );
    });
    return () => setUnauthorizedHandler(null);
  }, [notify]);

  useEffect(() => {
    const existingToken = getStoredAuthToken();
    if (!existingToken) {
      setAuthLoading(false);
      return;
    }

    let cancelled = false;
    void authService
      .getMe()
      .then((user) => {
        if (cancelled) return;
        setCurrentUser(user);
        currentUserRef.current = user;
        setActiveTab((prev) => {
          if (initialTvMode || initialTrackMode) return prev;
          return prev === 'dashboard' && user.role === 'counter_operator'
            ? defaultTabForRole(user.role)
            : prev;
        });
        void syncVenueFromBackend(activeVenueId, user);
      })
      .catch(() => {
        if (cancelled) return;
        clearStoredAuthToken();
        setCurrentUser(null);
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeVenueId, initialTvMode, initialTrackMode, syncVenueFromBackend]);

  const loginWithCredentials = useCallback(
    async (username: string, password: string) => {
      const session = await authService.login(username, password);
      setCurrentUser(session.user);
      currentUserRef.current = session.user;
      setPublicGuestMode(null);
      setActiveTab(defaultTabForRole(session.user.role));
      await syncVenueFromBackend(activeVenueId, session.user);
      notify(
        `Welcome, ${session.user.fullName}`,
        `Signed in as ${session.user.role.replace('_', ' ')}`,
        'success'
      );
    },
    [activeVenueId, notify, syncVenueFromBackend]
  );

  const bootstrapInitialAdmin = useCallback(
    async (payload: {
      username: string;
      fullName: string;
      email?: string;
      password: string;
    }) => {
      const session = await authService.bootstrapSuperAdmin(payload);
      setCurrentUser(session.user);
      currentUserRef.current = session.user;
      setPublicGuestMode(null);
      setActiveTab('dashboard');
      await syncVenueFromBackend(activeVenueId, session.user);
      notify(
        'Super Admin Initialized',
        `Account @${session.user.username} created with hashed credentials.`,
        'success'
      );
    },
    [activeVenueId, notify, syncVenueFromBackend]
  );

  const logoutSession = useCallback(async () => {
    await authService.logout();
    setCurrentUser(null);
    currentUserRef.current = null;
    setBackendOptimizationReport(null);
    setMlPrediction(null);
    setMlStatus(null);
    notify('Signed out', 'Active session token has been revoked.', 'info');
  }, [notify]);

  useEffect(() => {
    void syncVenueFromBackend(activeVenueId);
  }, [activeVenueId, syncVenueFromBackend]);

  useEffect(() => {
    if (backendConnected && currentUser?.role === 'super_admin') {
      void iotService.configureSimulator({ venue_id: activeVenueId }).catch(() => {});
    }
  }, [activeVenueId, backendConnected, currentUser?.role]);

  // Real-time WebSocket subscription per venue (queue + IoT telemetry + notifications)
  useEffect(() => {
    let closedByUser = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connectWs = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/v1/ws/queue?venue_id=${encodeURIComponent(activeVenueId)}`;

      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setWsConnected(false);
        return;
      }

      socket.onopen = () => {
        setWsConnected(true);
        setBackendConnected(true);
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send('ping');
          }
        }, 25000);
      };

      socket.onmessage = (evt) => {
        if (evt.data === 'pong') return;
        try {
          const msg = JSON.parse(evt.data) as WsQueueEventMessage;
          if (!msg || msg.venue_id !== activeVenueId) return;

          if (msg.tokens) {
            const mappedTokens = msg.tokens.map(mapToken);
            setTokens((prev) => [
              ...prev.filter((t) => t.venueId !== activeVenueId),
              ...mappedTokens,
            ]);
          }

          if (msg.counters) {
            const mappedCounters = msg.counters.map(mapCounter);
            setCounters((prev) => [
              ...prev.filter((c) => c.venueId !== activeVenueId),
              ...mappedCounters,
            ]);
          }

          if (msg.queues) {
            const mappedQueues = msg.queues.map(mapServiceQueueSnapshot);
            setBackendQueuesByVenue((prev) => ({
              ...prev,
              [activeVenueId]: mappedQueues,
            }));
          }

          if (msg.nodes) {
            const mappedNodes = msg.nodes.map(mapIoTNode);
            setIotNodes((prev) => [
              ...prev.filter((n) => n.venueId !== activeVenueId),
              ...mappedNodes,
            ]);
          }

          if (msg.sensor_logs) {
            const mappedLogs = msg.sensor_logs.map(mapSensorLog);
            setSensorLogs((prev) =>
              [...mappedLogs, ...prev.filter((l) => l.venueId !== activeVenueId)].slice(0, 60)
            );
          }

          if (msg.simulator) {
            const mappedSim = mapSimulatorStatus(msg.simulator);
            setSimulatorStatus(mappedSim);
            setLiveSimulation(mappedSim.running && mappedSim.mode === 'simulation');
          }

          if (typeof msg.total_visitors_today === 'number') {
            const count = msg.total_visitors_today;
            setVenues((prev) =>
              prev.map((v) =>
                v.id === activeVenueId ? { ...v, totalVisitorsToday: count } : v
              )
            );
          }

          if (msg.notifications) {
            const mappedNotifs = msg.notifications.map(mapVisitorNotification);
            setVenueNotifications(mappedNotifs);
            if (msg.event === 'queue_synced') {
              mappedNotifs.forEach((n) => seenVenueNotifIdsRef.current.add(n.id));
            } else {
              mappedNotifs.forEach((n) => {
                if (!seenVenueNotifIdsRef.current.has(n.id)) {
                  seenVenueNotifIdsRef.current.add(n.id);
                  if (browserNotificationsRef.current) {
                    triggerBrowserNotification(n.title, n.message, `venue-notif-${n.id}`);
                  }
                }
              });
            }
          }

          if (msg.token && (msg.event === 'token_called' || msg.event === 'token_recalled')) {
            const mapped = mapToken(msg.token);
            triggerAnnouncement(
              mapped,
              msg.event === 'token_recalled' ? 'recalled' : 'called'
            );
          }

          if (
            msg.event !== 'queue_synced' &&
            (currentUserRef.current?.role === 'super_admin' ||
              currentUserRef.current?.role === 'queue_manager')
          ) {
            void mlService
              .getVenuePrediction(activeVenueId)
              .then((pred) => setMlPrediction(pred))
              .catch(() => {});
            void optimizationService
              .getReport(activeVenueId)
              .then((opt) => setBackendOptimizationReport(opt))
              .catch(() => {});
          }

          setLastUpdatedAt(msg.timestamp ?? new Date().toISOString());
        } catch {
          // Ignore malformed WS packets
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connectWs, 3000);
        }
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connectWs();

    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [activeVenueId, triggerAnnouncement]);

  const refreshData = useCallback(async () => {
    await syncVenueFromBackend(activeVenueId);
  }, [activeVenueId, syncVenueFromBackend]);

  // Fallback HTTP refresh only when WebSocket connection is temporarily disconnected
  usePolling(
    () => {
      void syncVenueFromBackend(activeVenueId);
    },
    Math.max(2000, settings.pollingIntervalSec * 1000),
    !wsConnected
  );

  const venueCounters = useMemo(
    () => counters.filter((c) => c.venueId === activeVenue.id),
    [counters, activeVenue.id]
  );

  const venueTokens = useMemo(
    () => tokens.filter((t) => t.venueId === activeVenue.id),
    [tokens, activeVenue.id]
  );

  const serviceQueues = useMemo(
    () => backendQueuesByVenue[activeVenue.id] ?? [],
    [backendQueuesByVenue, activeVenue.id]
  );

  const venueNodes = useMemo(
    () => iotNodes.filter((n) => n.venueId === activeVenue.id),
    [iotNodes, activeVenue.id]
  );

  const venueSensorLogs = useMemo(
    () => sensorLogs.filter((l) => l.venueId === activeVenue.id).slice(0, 25),
    [sensorLogs, activeVenue.id]
  );

  const venueMqttFeed: MqttLogEntry[] = useMemo(
    () =>
      venueSensorLogs.slice(0, 12).map((log) => ({
        id: `mqtt-log-${log.id}`,
        venueId: log.venueId,
        topic: `${settings.mqttTopicPrefix}/${activeVenue.code}/${log.deviceId.toLowerCase()}/telemetry`,
        deviceId: log.deviceId,
        irDeltaIn: log.inDelta,
        irDeltaOut: log.outDelta,
        netOccupancy: log.occupancyAfter,
        ultrasonicCm: log.ultrasonicDistanceCm,
        densityPct: log.queueDensityPct,
        timestamp: log.recordedAt,
      })),
    [venueSensorLogs, settings.mqttTopicPrefix, activeVenue.code]
  );

  const optimizationReport = useMemo(() => {
    if (
      backendOptimizationReport &&
      backendOptimizationReport.venueId === activeVenue.id
    ) {
      return backendOptimizationReport;
    }
    return createEmptyOptimizationReport(activeVenue.id);
  }, [backendOptimizationReport, activeVenue.id]);

  const venueAlerts: SurgeAlert[] = useMemo(() => {
    const derived: SurgeAlert[] = optimizationReport.recommendations.map((rec) => ({
      id: rec.id,
      venueId: activeVenue.id,
      severity:
        rec.severity === 'Critical'
          ? 'critical'
          : rec.severity === 'High'
            ? 'warning'
            : 'info',
      title: rec.title,
      description: rec.message,
      recommendedAction: rec.targetCounterCode
        ? `Confirm action for ${rec.targetCounterCode}`
        : 'Review recommendation on Operations Overview',
      suggestedCounterId: rec.targetCounterId ?? undefined,
      timestamp: lastUpdatedAt,
      resolved: false,
    }));

    venueNodes
      .filter((n) => n.status !== 'Online')
      .forEach((n) => {
        derived.push({
          id: `sensor-${n.deviceId}-${n.status}`,
          venueId: activeVenue.id,
          severity: n.status === 'Error' ? 'critical' : 'warning',
          title: `Sensor ${n.deviceId} ${n.status}`,
          description: n.errorMessage ?? `${n.zoneName} telemetry heartbeat interrupted.`,
          recommendedAction: 'Inspect IoT Device Monitor diagnostics.',
          timestamp: n.lastHeartbeat,
          resolved: false,
        });
      });

    return derived.filter((a) => !dismissedAlertIds.has(a.id));
  }, [optimizationReport, venueNodes, activeVenue.id, dismissedAlertIds, lastUpdatedAt]);

  const analytics: VenueAnalytics = useMemo(
    () => ({
      ...EMPTY_VENUE_ANALYTICS,
      mlMetrics: {
        modelName: mlStatus?.modelName ?? mlPrediction?.modelName ?? EMPTY_VENUE_ANALYTICS.mlMetrics.modelName,
        maeMinutes: mlStatus?.maeMinutes ?? mlPrediction?.maeMinutes ?? 0,
        r2Score: mlStatus?.r2Score ?? mlPrediction?.r2Score ?? 0,
        surgeAccuracyPct: mlStatus?.surgeAccuracyPct ?? 0,
        lastTrained: mlStatus?.trainedAt
          ? new Date(mlStatus.trainedAt).toLocaleString()
          : 'Loaded',
      },
    }),
    [mlStatus, mlPrediction]
  );

  const metrics: DashboardMetrics = useMemo(() => {
    const waitingTokens = venueTokens.filter((t) => t.status === 'Waiting');
    const servingTokens = venueTokens
      .filter((t) => t.status === 'Serving' || t.status === 'Called')
      .sort((a, b) => {
        if (a.status === 'Serving' && b.status !== 'Serving') return -1;
        if (b.status === 'Serving' && a.status !== 'Serving') return 1;
        return (
          new Date(b.calledAt ?? b.issuedAt).getTime() -
          new Date(a.calledAt ?? a.issuedAt).getTime()
        );
      });
    const activeCountersList = venueCounters.filter((c) => c.status === 'online');

    const avgWaitRaw =
      waitingTokens.length > 0
        ? waitingTokens.reduce((acc, t) => acc + t.predictedWaitMin, 0) / waitingTokens.length
        : venueCounters.length > 0
          ? venueCounters.reduce((acc, c) => acc + c.avgHandleMin, 0) / venueCounters.length
          : 0;

    const peakDensityPct =
      venueNodes.length > 0 ? Math.max(...venueNodes.map((n) => n.queueDensityPct)) : 0;

    const netPhysicalOccupancy = venueNodes.reduce((acc, n) => acc + n.netOccupancy, 0);
    const totalEntriesToday = venueNodes.reduce((acc, n) => acc + n.irInCount, 0);
    const totalExitsToday = venueNodes.reduce((acc, n) => acc + n.irOutCount, 0);
    const onlineSensors = venueNodes.filter((n) => n.status === 'Online').length;
    const offlineSensors = venueNodes.filter((n) => n.status === 'Offline').length;
    const errorSensors = venueNodes.filter((n) => n.status === 'Error').length;

    let congestionLevel: CongestionLevel = 'Low';
    if (
      backendOptimizationReport &&
      backendOptimizationReport.venueId === activeVenue.id
    ) {
      congestionLevel = backendOptimizationReport.congestionLevel;
    } else if (
      peakDensityPct >= settings.surgeThresholdPct + 12 ||
      waitingTokens.length > Math.max(1, activeCountersList.length) * 6
    ) {
      congestionLevel = 'Critical';
    } else if (
      peakDensityPct >= settings.surgeThresholdPct ||
      waitingTokens.length > Math.max(1, activeCountersList.length) * 4
    ) {
      congestionLevel = 'High';
    } else if (
      peakDensityPct >= settings.surgeThresholdPct - 20 ||
      waitingTokens.length > Math.max(1, activeCountersList.length) * 2
    ) {
      congestionLevel = 'Medium';
    }

    return {
      totalVisitorsToday: activeVenue.totalVisitorsToday,
      yesterdayVisitors: activeVenue.yesterdayVisitors,
      waitingVisitors: waitingTokens.length,
      priorityWaitingCount: waitingTokens.filter((t) => t.priority !== 'standard').length,
      currentlyServingTokens: servingTokens,
      primaryServingToken: servingTokens[0] ?? null,
      averageWaitMin: Number(avgWaitRaw.toFixed(1)),
      activeCounters: activeCountersList.length,
      totalCounters: venueCounters.length,
      congestionLevel,
      peakDensityPct,
      netPhysicalOccupancy,
      totalEntriesToday,
      totalExitsToday,
      onlineSensors,
      offlineSensors,
      errorSensors,
    };
  }, [
    activeVenue,
    venueTokens,
    venueCounters,
    venueNodes,
    settings.surgeThresholdPct,
    backendOptimizationReport,
  ]);

  const configureSimulator = useCallback(
    async (patch: { mode?: SensorSourceMode; running?: boolean; intervalSec?: number }) => {
      try {
        const updated = await iotService.configureSimulator({
          venue_id: activeVenue.id,
          mode: patch.mode,
          running: patch.running,
          interval_sec: patch.intervalSec,
        });
        setSimulatorStatus(updated);
        setLiveSimulation(updated.running && updated.mode === 'simulation');
        await syncVenueFromBackend(activeVenue.id);
        notify(
          updated.mode === 'hardware'
            ? 'Switched to Real ESP32 Hardware Mode'
            : `Virtual Simulation ${updated.running ? 'Started' : 'Paused'}`,
          updated.mode === 'hardware'
            ? 'Synthetic simulator stopped; listening for ESP32 telemetry'
            : `Interval: ${updated.intervalSec}s`,
          'info'
        );
      } catch (err) {
        notify(
          'Simulator update failed',
          err instanceof Error ? err.message : 'Unable to reach SmartQ API',
          'warning'
        );
      }
    },
    [activeVenue.id, syncVenueFromBackend, notify]
  );

  const triggerSimulatorTick = useCallback(async () => {
    try {
      const updatedNodes = await iotService.triggerSimulatorTick(activeVenue.id);
      setIotNodes((prev) => [
        ...prev.filter((n) => n.venueId !== activeVenue.id),
        ...updatedNodes,
      ]);
      if (!wsConnected) {
        await syncVenueFromBackend(activeVenue.id);
      }
    } catch (err) {
      notify(
        'Simulator tick failed',
        err instanceof Error ? err.message : 'Backend API unavailable',
        'warning'
      );
    }
  }, [wsConnected, activeVenue.id, syncVenueFromBackend, notify]);

  const sendSensorAction = useCallback(
    async (
      deviceId: string,
      action: 'entry' | 'exit' | 'status' | 'surge' | 'reset',
      options?: { count?: number; status?: SensorStatus; errorMessage?: string }
    ) => {
      try {
        const updated = await iotService.sendDeviceAction(deviceId, {
          action,
          count: options?.count ?? 1,
          status: options?.status,
          error_message: options?.errorMessage,
        });
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify(
          `Sensor ${updated.deviceId} updated`,
          `${updated.status} • Occ ${updated.netOccupancy} (In ${updated.irInCount} / Out ${updated.irOutCount})`,
          updated.status === 'Error' || updated.status === 'Offline' ? 'warning' : 'success'
        );
      } catch (err) {
        notify(
          'Sensor action failed',
          err instanceof Error ? err.message : 'Backend API unavailable',
          'warning'
        );
      }
    },
    [wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const issueToken = useCallback(
    async (input: IssueTokenInput): Promise<QueueToken> => {
      const serviceCfg =
        activeVenue.services.find(
          (s) => s.code === input.serviceType || s.name === input.serviceType
        ) ?? activeVenue.services[0];

      try {
        const created = await queueService.issueToken({
          venue_id: activeVenue.id,
          visitor_name: input.visitorName.trim(),
          phone_masked: input.phoneMasked?.trim() || 'Walk-in / Kiosk',
          service_category: serviceCfg?.name ?? input.serviceType,
          priority: input.priority,
          source: input.source,
          notes: input.notes?.trim() || undefined,
          token_id: input.tokenId?.trim() || undefined,
        });

        setBackendConnected(true);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify(
          `Token ${created.tokenNumber} issued`,
          `${created.serviceCategory} • Queue #${created.queuePosition} • Est. ${created.predictedWaitMin} min`,
          'success'
        );
        return created;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach SmartQ backend API';
        notify('Unable to generate token', msg, 'warning');
        throw err;
      }
    },
    [activeVenue, wsConnected, syncVenueFromBackend, notify]
  );

  const updateTokenStatus = useCallback(
    async (tokenIdentifier: string, status: TokenStatus) => {
      const target = tokens.find(
        (t) => t.id === tokenIdentifier || t.tokenNumber === tokenIdentifier
      );
      if (!target) return;

      try {
        const updated = await queueService.updateTokenStatus(target.tokenNumber, status);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        if (status !== 'Called') {
          notify(`Token ${updated.tokenNumber} → ${status}`, updated.visitorName, 'info');
        }
      } catch (err) {
        notify(
          'Action blocked',
          err instanceof Error ? err.message : 'Unable to update token status',
          'warning'
        );
      }
    },
    [tokens, wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const callNextToken = useCallback(
    async (counterId: string, serviceCategory?: string): Promise<QueueToken | null> => {
      const counter = counters.find((c) => c.id === counterId);
      if (!counter) return null;

      try {
        const called = await queueService.callNext(counterId, serviceCategory);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
          triggerAnnouncement(called, 'called');
        }
        return called;
      } catch (err) {
        notify(
          `Queue Notice (${counter.code})`,
          err instanceof Error ? err.message : 'Unable to call next token',
          'warning'
        );
        return null;
      }
    },
    [counters, wsConnected, activeVenue.id, syncVenueFromBackend, triggerAnnouncement, notify]
  );

  const callNextInCategory = useCallback(
    async (serviceCategory: string, counterId?: string): Promise<QueueToken | null> => {
      try {
        const called = await queueService.callNextInCategory(
          activeVenue.id,
          serviceCategory,
          counterId
        );
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
          triggerAnnouncement(called, 'called');
        }
        return called;
      } catch (err) {
        notify(
          'Unable to call next',
          err instanceof Error ? err.message : 'No eligible counter available',
          'warning'
        );
        return null;
      }
    },
    [activeVenue.id, wsConnected, syncVenueFromBackend, triggerAnnouncement, notify]
  );

  const recallToken = useCallback(
    async (tokenIdentifier: string): Promise<QueueToken | null> => {
      const target = tokens.find(
        (t) => t.id === tokenIdentifier || t.tokenNumber === tokenIdentifier
      );
      if (!target) return null;

      try {
        const recalled = await queueService.recallToken(target.tokenNumber);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
          triggerAnnouncement(recalled, 'recalled');
        }
        return recalled;
      } catch (err) {
        notify(
          'Recall failed',
          err instanceof Error ? err.message : 'Unable to recall token',
          'warning'
        );
        return null;
      }
    },
    [tokens, wsConnected, activeVenue.id, syncVenueFromBackend, triggerAnnouncement, notify]
  );

  const recallCounterToken = useCallback(
    async (counterId: string): Promise<QueueToken | null> => {
      const counter = counters.find((c) => c.id === counterId);
      if (!counter || !counter.currentTokenNumber) {
        notify('No active token', 'Call a token at this counter first.', 'warning');
        return null;
      }

      try {
        const recalled = await queueService.recallAtCounter(counterId);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
          triggerAnnouncement(recalled, 'recalled');
        }
        return recalled;
      } catch (err) {
        notify(
          'Recall failed',
          err instanceof Error ? err.message : 'Unable to recall counter token',
          'warning'
        );
        return null;
      }
    },
    [counters, wsConnected, activeVenue.id, syncVenueFromBackend, triggerAnnouncement, notify]
  );

  const completeCounterToken = useCallback(
    async (counterId: string) => {
      const targetCounter = counters.find((c) => c.id === counterId);
      if (!targetCounter || !targetCounter.currentTokenId) return;

      try {
        await queueService.completeCounter(counterId);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify(
          `Token ${targetCounter.currentTokenNumber} completed`,
          `Served at ${targetCounter.code}`,
          'success'
        );
      } catch (err) {
        notify(
          'Complete failed',
          err instanceof Error ? err.message : 'Unable to complete token',
          'warning'
        );
      }
    },
    [counters, wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const completeToken = useCallback(
    async (tokenIdentifier: string) => {
      await updateTokenStatus(tokenIdentifier, 'Completed');
    },
    [updateTokenStatus]
  );

  const skipCounterToken = useCallback(
    async (counterId: string) => {
      const targetCounter = counters.find((c) => c.id === counterId);
      if (!targetCounter || !targetCounter.currentTokenId) return;

      try {
        await queueService.skipAtCounter(counterId);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify(
          `Token ${targetCounter.currentTokenNumber} skipped`,
          `Desk ${targetCounter.code} is now available`,
          'warning'
        );
      } catch (err) {
        notify(
          'Skip failed',
          err instanceof Error ? err.message : 'Unable to skip token',
          'warning'
        );
      }
    },
    [counters, wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const skipToken = useCallback(
    async (tokenIdentifier: string) => {
      await updateTokenStatus(tokenIdentifier, 'Skipped');
    },
    [updateTokenStatus]
  );

  const cancelToken = useCallback(
    async (tokenIdentifier: string) => {
      await updateTokenStatus(tokenIdentifier, 'Cancelled');
    },
    [updateTokenStatus]
  );

  const transferTokenStage = useCallback(
    async (tokenIdentifier: string, nextServiceType: string) => {
      const target = tokens.find(
        (t) => t.id === tokenIdentifier || t.tokenNumber === tokenIdentifier
      );
      if (!target) return;

      const svc = activeVenue.services.find(
        (s) => s.code === nextServiceType || s.name === nextServiceType
      );

      try {
        await queueService.updateToken(target.tokenNumber, {
          service_category: svc?.name ?? nextServiceType,
        });
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify(
          `Transferred ${target.tokenNumber} → ${svc?.name ?? nextServiceType}`,
          'Returned to target service category queue',
          'info'
        );
      } catch (err) {
        notify(
          'Transfer failed',
          err instanceof Error ? err.message : 'Unable to transfer token stage',
          'warning'
        );
      }
    },
    [tokens, activeVenue, wsConnected, syncVenueFromBackend, notify]
  );

  const updateTokenPriority = useCallback(
    async (tokenIdentifier: string, priority: PriorityLevel) => {
      const target = tokens.find(
        (t) => t.id === tokenIdentifier || t.tokenNumber === tokenIdentifier
      );
      if (!target) return;

      try {
        await queueService.updateToken(target.tokenNumber, { priority });
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify('Visitor priority updated', `Priority set to ${priority.toUpperCase()}`, 'info');
      } catch (err) {
        notify(
          'Priority update failed',
          err instanceof Error ? err.message : 'Unable to update priority',
          'warning'
        );
      }
    },
    [tokens, wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const updateTokenNotes = useCallback(
    async (tokenIdentifier: string, notes: string) => {
      const target = tokens.find(
        (t) => t.id === tokenIdentifier || t.tokenNumber === tokenIdentifier
      );
      if (!target) return;

      try {
        await queueService.updateToken(target.tokenNumber, { notes });
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify('Visitor record updated', 'Operational notes saved to database', 'success');
      } catch (err) {
        notify(
          'Save failed',
          err instanceof Error ? err.message : 'Unable to update visitor notes',
          'warning'
        );
      }
    },
    [tokens, wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const toggleCounterStatus = useCallback(
    async (counterId: string, status: CounterStatus) => {
      const target = counters.find((c) => c.id === counterId);

      try {
        await queueService.updateCounterStatus(counterId, status);
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        if (target) {
          notify(
            `Counter ${target.code} set ${status.toUpperCase()}`,
            target.name,
            status === 'online' ? 'success' : 'warning'
          );
        }
      } catch (err) {
        notify(
          'Counter update failed',
          err instanceof Error ? err.message : 'Unable to update counter status',
          'warning'
        );
      }
    },
    [counters, wsConnected, activeVenue.id, syncVenueFromBackend, notify]
  );

  const addCounter = useCallback(
    async (input: CreateCounterInput) => {
      const cleanCode = input.code.trim().toUpperCase() || `DESK-${venueCounters.length + 1}`;
      const cleanOperator = input.operatorName.trim() || 'Assigned Operator';
      const serviceList =
        input.serviceTypes.length > 0
          ? input.serviceTypes
          : [activeVenue.services[0]?.code ?? 'GEN'];

      try {
        await queueService.createCounter({
          venue_id: activeVenue.id,
          code: cleanCode,
          name: input.name.trim() || `Service Desk ${cleanCode}`,
          operator_name: cleanOperator,
          service_types: serviceList,
        });
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
        notify(`Counter ${cleanCode} provisioned`, 'Saved to database', 'success');
      } catch (err) {
        notify(
          'Provisioning failed',
          err instanceof Error ? err.message : 'Unable to create counter',
          'warning'
        );
      }
    },
    [activeVenue, venueCounters.length, wsConnected, syncVenueFromBackend, notify]
  );

  const triggerCrowdSurge = useCallback(() => {
    const primaryNode = venueNodes[0];
    if (!primaryNode) {
      notify('No IoT sensor available', 'Sync venue sensors before triggering a surge.', 'warning');
      return;
    }
    void sendSensorAction(primaryNode.deviceId, 'surge', { count: 16 });
  }, [venueNodes, sendSensorAction, notify]);

  const normalizeSensors = useCallback(() => {
    const primaryNode = venueNodes[0];
    if (!primaryNode) return;
    void sendSensorAction(primaryNode.deviceId, 'reset');
  }, [venueNodes, sendSensorAction]);

  const resolveAlert = useCallback((alertId: string) => {
    setDismissedAlertIds((prev) => new Set(prev).add(alertId));
  }, []);

  const retrainMlModels = useCallback(async () => {
    try {
      const updated = await mlService.retrain();
      setMlStatus(updated);
      const refreshedPred = await mlService.getVenuePrediction(activeVenue.id);
      setMlPrediction(refreshedPred);
      notify(
        'ML Models Retrained',
        `${updated.modelName} (${updated.modelMaturity.toUpperCase()}) • MAE ${updated.maeMinutes}m`,
        'success'
      );
    } catch (err) {
      notify(
        'Retraining unavailable',
        err instanceof Error ? err.message : 'Ensure FastAPI backend is running',
        'warning'
      );
    }
  }, [activeVenue.id, notify]);

  const applyOptimizationAction = useCallback(
    async (recommendationId: string, payload: ApplyRecommendationInput) => {
      setApplyingRecommendationId(recommendationId);
      try {
        const result = await optimizationService.applyRecommendation(activeVenue.id, payload);
        setBackendOptimizationReport(result.report);
        await syncVenueFromBackend(activeVenue.id);
        notify(
          result.applied ? 'Optimization applied' : 'No change required',
          result.message,
          result.applied ? 'success' : 'info'
        );
      } catch (err) {
        notify(
          'Optimization action blocked',
          err instanceof Error ? err.message : 'Unable to apply recommendation',
          'warning'
        );
      } finally {
        setApplyingRecommendationId(null);
      }
    },
    [activeVenue.id, syncVenueFromBackend, notify]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AdminSettingsState>) => {
      try {
        const saved = await settingsService.updateSettings(activeVenue.id, patch);
        setSettings(saved);
        notify('Settings saved', 'SmartQ configuration persisted to SQLite database', 'success');
      } catch (err) {
        notify(
          'Failed to save settings',
          err instanceof Error ? err.message : 'Super Admin permissions required',
          'warning'
        );
        throw err;
      }
    },
    [activeVenue.id, notify]
  );

  const updateVenueConfig = useCallback(
    async (patch: Partial<Pick<Venue, 'slaWaitMinutes' | 'maxZoneCapacity'>>) => {
      try {
        const updatedVenue = await queueService.updateVenue(activeVenue.id, {
          sla_wait_minutes: patch.slaWaitMinutes,
          max_zone_capacity: patch.maxZoneCapacity,
        });
        setVenues((prev) => prev.map((v) => (v.id === activeVenue.id ? updatedVenue : v)));
        if (!wsConnected) {
          await syncVenueFromBackend(activeVenue.id);
        }
      } catch (err) {
        notify(
          'Venue update failed',
          err instanceof Error ? err.message : 'Unable to update venue thresholds',
          'warning'
        );
        throw err;
      }
    },
    [activeVenue.id, wsConnected, syncVenueFromBackend, notify]
  );

  const value: SmartQContextValue = {
    currentUser,
    authLoading,
    publicGuestMode,
    setPublicGuestMode,
    loginWithCredentials,
    bootstrapInitialAdmin,
    logoutSession,
    venues,
    activeVenue,
    activeTab,
    setActiveTab,
    isTvFullScreen,
    setIsTvFullScreen,
    isTrackFullScreen,
    setIsTrackFullScreen,
    trackedTokenNumber,
    setTrackedTokenNumber,
    openTokenTracker,
    venueNotifications,
    setActiveVenueId,
    counters: venueCounters,
    tokens: venueTokens,
    serviceQueues,
    iotNodes: venueNodes,
    sensorLogs: venueSensorLogs,
    simulatorStatus,
    mqttStatus,
    mlPrediction,
    mlStatus,
    retrainMlModels,
    optimizationReport,
    applyingRecommendationId,
    applyOptimizationAction,
    mqttFeed: venueMqttFeed,
    alerts: venueAlerts,
    analytics,
    metrics,
    settings,
    backendConnected,
    venueLoading,
    wsConnected,
    latestAnnouncement,
    dismissAnnouncement,
    liveSimulation,
    setLiveSimulation,
    lastUpdatedAt,
    toasts,
    dismissToast,
    notify,
    refreshData,
    issueToken,
    callNextToken,
    callNextInCategory,
    recallCounterToken,
    recallToken,
    completeCounterToken,
    completeToken,
    skipCounterToken,
    skipToken,
    cancelToken,
    updateTokenStatus,
    transferTokenStage,
    updateTokenPriority,
    updateTokenNotes,
    toggleCounterStatus,
    addCounter,
    configureSimulator,
    triggerSimulatorTick,
    sendSensorAction,
    triggerCrowdSurge,
    normalizeSensors,
    resolveAlert,
    updateSettings,
    updateVenueConfig,
  };

  return <SmartQContext.Provider value={value}>{children}</SmartQContext.Provider>;
};

export function useSmartQ(): SmartQContextValue {
  const ctx = useContext(SmartQContext);
  if (!ctx) {
    throw new Error('useSmartQ must be used within a SmartQProvider');
  }
  return ctx;
}
