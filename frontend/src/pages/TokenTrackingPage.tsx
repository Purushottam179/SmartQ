import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Hash,
  MapPin,
  MessageSquare,
  Radio,
  Search,
  Send,
  Smartphone,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VisitorSupportAssistant } from '../components/ai/VisitorSupportAssistant';
import { TrackingHeroSkeleton } from '../components/common/Skeleton';
import { EmptyState, ErrorState } from '../components/common/StateFeedback';
import { StatusBadge, getPriorityTone, getTokenStatusTone } from '../components/common/StatusBadge';
import { useSmartQ } from '../context/SmartQContext';
import {
  BackendVisitorNotification,
  BrowserPermissionState,
  getBrowserPermissionState,
  mapVisitorNotification,
  notificationService,
  playVisitorAlertTone,
  requestBrowserNotificationPermission,
  triggerBrowserNotification,
} from '../services/notificationService';
import { BackendToken, mapToken } from '../services/queueService';
import { ExtensionDispatchPreview, TokenTrackingSnapshot, VisitorNotification } from '../types';
import { formatClockTime, formatMinutes } from '../utils/formatters';

interface WsTrackEventPayload {
  event: string;
  detail?: string;
  token?: BackendToken;
  venue_id?: string;
  venue_name?: string;
  venue_location?: string;
  people_ahead?: number;
  turn_approaching?: boolean;
  approaching_threshold_positions?: number;
  currently_serving_token?: string | null;
  currently_serving_counter?: string | null;
  notifications?: BackendVisitorNotification[];
  unread_count?: number;
  channels?: TokenTrackingSnapshot['channels'];
}

const PROGRESS_STEPS = [
  { key: 'issued', label: 'Token Issued' },
  { key: 'waiting', label: 'In Queue' },
  { key: 'approaching', label: 'Turn Approaching' },
  { key: 'called', label: 'Called / Serving' },
  { key: 'completed', label: 'Completed' },
];

function getStepIndex(snapshot: TokenTrackingSnapshot): number {
  const s = snapshot.token.status;
  if (s === 'Completed') return 4;
  if (s === 'Called' || s === 'Serving') return 3;
  if (s === 'Waiting' && snapshot.turnApproaching) return 2;
  if (s === 'Waiting') return 1;
  return 1;
}

function getNotificationIcon(eventType: string) {
  switch (eventType) {
    case 'token_called':
    case 'token_recalled':
      return <BellRing className="h-4 w-4 text-emerald-600" />;
    case 'turn_approaching':
      return <Clock className="h-4 w-4 text-amber-600" />;
    case 'token_completed':
      return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
    default:
      return <Bell className="h-4 w-4 text-sky-600" />;
  }
}

export const TokenTrackingPage: React.FC = () => {
  const {
    activeVenue,
    tokens,
    backendConnected,
    trackedTokenNumber,
    setTrackedTokenNumber,
    isTrackFullScreen,
    setIsTrackFullScreen,
    setActiveTab,
    settings,
    notify,
  } = useSmartQ();

  const [inputQuery, setInputQuery] = useState<string>(
    trackedTokenNumber || tokens[0]?.tokenNumber || ''
  );
  const [activeTokenId, setActiveTokenId] = useState<string>(
    trackedTokenNumber || tokens[0]?.tokenNumber || ''
  );
  const [trackingSnapshot, setTrackingSnapshot] = useState<TokenTrackingSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [trackWsConnected, setTrackWsConnected] = useState<boolean>(false);
  const [browserPermission, setBrowserPermission] = useState<BrowserPermissionState>(() =>
    getBrowserPermissionState()
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [extensionPreview, setExtensionPreview] = useState<ExtensionDispatchPreview | null>(null);

  const seenNotifIdsRef = useRef<Set<number>>(new Set());

  // Sync when navigated via TokenReceiptCard or URL parameter
  useEffect(() => {
    if (trackedTokenNumber && trackedTokenNumber !== activeTokenId) {
      setInputQuery(trackedTokenNumber);
      setActiveTokenId(trackedTokenNumber);
      seenNotifIdsRef.current.clear();
      setExtensionPreview(null);
    }
  }, [trackedTokenNumber, activeTokenId]);

  const dispatchVisitorAlertsForNewNotifications = useCallback(
    (incoming: VisitorNotification[], isInitialLoad: boolean) => {
      if (isInitialLoad) {
        incoming.forEach((n) => seenNotifIdsRef.current.add(n.id));
        return;
      }

      incoming.forEach((n) => {
        if (seenNotifIdsRef.current.has(n.id)) return;
        seenNotifIdsRef.current.add(n.id);

        if (soundEnabled) {
          const toneKind =
            n.eventType === 'token_called' || n.eventType === 'token_recalled'
              ? 'called'
              : n.eventType === 'token_completed'
                ? 'completed'
                : 'approaching';
          playVisitorAlertTone(toneKind);
        }

        if (settings.browserNotificationsEnabled && getBrowserPermissionState() === 'granted') {
          triggerBrowserNotification(n.title, n.message, `smartq-track-${n.tokenId}-${n.id}`);
        }

        notify(n.title, n.message, n.severity === 'warning' ? 'warning' : 'success');
      });
    },
    [soundEnabled, settings.browserNotificationsEnabled, notify]
  );

  const fetchSnapshot = useCallback(
    async (identifier: string) => {
      if (!identifier.trim()) return;
      setLoading(true);
      setErrorMsg(null);
      setExtensionPreview(null);

      try {
        const snap = await notificationService.trackToken(identifier);
        setTrackingSnapshot(snap);
        dispatchVisitorAlertsForNewNotifications(snap.notifications, true);
      } catch (err) {
        setTrackingSnapshot(null);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : `Unable to fetch live tracking data for '${identifier}'.`
        );
      } finally {
        setLoading(false);
      }
    },
    [dispatchVisitorAlertsForNewNotifications]
  );

  // Initial REST snapshot load when tracked token changes
  useEffect(() => {
    if (activeTokenId) {
      void fetchSnapshot(activeTokenId);
    }
  }, [activeTokenId, fetchSnapshot]);

  // Dedicated real-time per-token WebSocket stream (/api/v1/ws/track/{token_identifier})
  useEffect(() => {
    if (!backendConnected || !activeTokenId.trim()) {
      setTrackWsConnected(false);
      return;
    }

    let closedByUser = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connectTrackWs = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/v1/ws/track/${encodeURIComponent(
        activeTokenId.trim()
      )}`;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setTrackWsConnected(false);
        return;
      }

      socket.onopen = () => {
        setTrackWsConnected(true);
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send('ping');
          }
        }, 25000);
      };

      socket.onmessage = (evt) => {
        if (evt.data === 'pong') return;
        try {
          const msg = JSON.parse(evt.data) as WsTrackEventPayload;
          if (msg.event === 'token_not_found') {
            setErrorMsg(msg.detail ?? `Token '${activeTokenId}' not found.`);
            setTrackingSnapshot(null);
            return;
          }
          if (!msg.token) return;

          const mappedTok = mapToken(msg.token);
          const mappedNotifs = (msg.notifications ?? []).map(mapVisitorNotification);
          const isInitial = msg.event === 'tracking_synced';
          dispatchVisitorAlertsForNewNotifications(mappedNotifs, isInitial);

          setTrackingSnapshot((prev) => ({
            token: mappedTok,
            venueId: msg.venue_id ?? prev?.venueId ?? activeVenue.id,
            venueName: msg.venue_name ?? prev?.venueName ?? activeVenue.name,
            venueLocation: msg.venue_location ?? prev?.venueLocation ?? activeVenue.location,
            peopleAhead: msg.people_ahead ?? prev?.peopleAhead ?? 0,
            turnApproaching: msg.turn_approaching ?? prev?.turnApproaching ?? false,
            approachingThresholdPositions:
              msg.approaching_threshold_positions ??
              prev?.approachingThresholdPositions ??
              2,
            currentlyServingToken:
              msg.currently_serving_token !== undefined
                ? msg.currently_serving_token
                : (prev?.currentlyServingToken ?? null),
            currentlyServingCounter:
              msg.currently_serving_counter !== undefined
                ? msg.currently_serving_counter
                : (prev?.currentlyServingCounter ?? null),
            notifications: mappedNotifs,
            unreadCount: msg.unread_count ?? mappedNotifs.filter((n) => !n.isRead).length,
            channels: msg.channels ?? prev?.channels ?? [],
          }));
          setErrorMsg(null);
        } catch {
          // Ignore malformed WS message
        }
      };

      socket.onclose = () => {
        setTrackWsConnected(false);
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connectTrackWs, 3000);
        }
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connectTrackWs();

    return () => {
      closedByUser = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [
    backendConnected,
    activeTokenId,
    activeVenue.id,
    activeVenue.name,
    activeVenue.location,
    dispatchVisitorAlertsForNewNotifications,
  ]);

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputQuery.trim().toUpperCase();
    if (!cleaned) return;
    seenNotifIdsRef.current.clear();
    setTrackedTokenNumber(cleaned);
    setActiveTokenId(cleaned);
  };

  const handleQuickSelectToken = (tokenNumber: string) => {
    seenNotifIdsRef.current.clear();
    setInputQuery(tokenNumber);
    setTrackedTokenNumber(tokenNumber);
    setActiveTokenId(tokenNumber);
  };

  const handleEnableBrowserNotifications = async () => {
    const result = await requestBrowserNotificationPermission();
    setBrowserPermission(result);
    if (result === 'granted') {
      triggerBrowserNotification(
        'SmartQ Live Alerts Enabled',
        `You will be notified when Token ${activeTokenId || 'yours'} approaches or is called.`,
        'smartq-perm-ok'
      );
      notify(
        'Browser Notifications Enabled',
        'You will receive live native alerts when your turn approaches or is called.',
        'success'
      );
    } else if (result === 'denied') {
      notify(
        'Browser Notifications Blocked',
        'Enable notification permission in browser site settings to receive push alerts.',
        'warning'
      );
    }
  };

  const handleTestBrowserAlert = () => {
    const fired = triggerBrowserNotification(
      `SmartQ Preview: Token ${trackingSnapshot?.token.tokenNumber ?? 'GEN-101'}`,
      'Proceed to Counter C1 when your token is called.',
      'smartq-test-alert'
    );
    if (soundEnabled) playVisitorAlertTone('called');
    notify(
      fired ? 'Browser & In-App Alert Sent' : 'In-App Alert Preview Sent',
      fired
        ? 'Native browser notification dispatched.'
        : 'Enable browser permission above for native OS alerts.',
      'info'
    );
  };

  const handleMarkAllRead = async () => {
    if (!trackingSnapshot) return;
    if (backendConnected) {
      await notificationService.markAllRead(trackingSnapshot.token.tokenNumber);
    }
    setTrackingSnapshot((prev) =>
      prev
        ? {
            ...prev,
            unreadCount: 0,
            notifications: prev.notifications.map((n) => ({ ...n, isRead: true })),
          }
        : null
    );
  };

  const handlePreviewExtension = async (channel: 'sms' | 'whatsapp') => {
    if (!trackingSnapshot) return;
    if (backendConnected) {
      try {
        const res = await notificationService.previewExtensionDispatch(
          trackingSnapshot.token.tokenNumber,
          channel
        );
        setExtensionPreview(res);
        return;
      } catch {
        // Fallback below
      }
    }
    setExtensionPreview({
      channel,
      enabled: false,
      status: 'optional_future_extension',
      recipientHint: trackingSnapshot.token.phoneMasked,
      renderedMessage: `SmartQ Update: Token ${trackingSnapshot.token.tokenNumber} (${trackingSnapshot.token.serviceCategory}) is ${trackingSnapshot.token.status}. Queue Position: ${trackingSnapshot.token.queuePosition > 0 ? `#${trackingSnapshot.token.queuePosition}` : 'Active/Closed'}.`,
      note: `${channel.toUpperCase()} is configured as an optional future extension. In-App & Browser notifications handle live delivery.`,
    });
  };

  const openStandaloneWindow = () => {
    const url = `${window.location.origin}/?mode=track${
      activeTokenId ? `&token=${encodeURIComponent(activeTokenId)}` : ''
    }`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const quickPickTokens = useMemo(() => tokens.slice(0, 6), [tokens]);
  const activeStepIdx = trackingSnapshot ? getStepIndex(trackingSnapshot) : 0;

  return (
    <div
      className={
        isTrackFullScreen
          ? 'mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6'
          : 'space-y-6 animate-fade-in-up'
      }
    >
      {/* Standalone Header Bar when opened as ?mode=track */}
      {isTrackFullScreen && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-card">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 text-sky-300">
              <Radio className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-navy-900">
                SmartQ Live Visitor Tracker
              </p>
              <p className="text-xs text-slate-500">{activeVenue.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsTrackFullScreen(false);
              setActiveTab('dashboard');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </button>
        </div>
      )}

      {/* Token Search & Notification Preferences Top Bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-navy-900">
                Track Your Digital Queue Token
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  trackWsConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    trackWsConnected ? 'animate-ping bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                {trackWsConnected ? 'WebSocket Live' : backendConnected ? 'Connecting WS...' : 'Local Preview'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Enter your Token ID (e.g. GEN-101) to view real-time position, estimated wait time,
              and receive instant approaching-turn &amp; counter-call notifications.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                soundEnabled
                  ? 'border-sky-200 bg-sky-50 text-sky-800'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              {soundEnabled ? 'Sound On' : 'Muted'}
            </button>

            <button
              type="button"
              onClick={() => void handleEnableBrowserNotifications()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                browserPermission === 'granted'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {browserPermission === 'granted' ? (
                <BellRing className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              {browserPermission === 'granted'
                ? 'Browser Alerts Active'
                : browserPermission === 'denied'
                  ? 'Browser Alerts Blocked'
                  : browserPermission === 'unsupported'
                    ? 'Browser Alerts N/A'
                    : 'Enable Browser Alerts'}
            </button>

            {!isTrackFullScreen && (
              <button
                type="button"
                onClick={openStandaloneWindow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Standalone Visitor View
              </button>
            )}
          </div>
        </div>

        {/* Lookup Form */}
        <form onSubmit={handleLookupSubmit} className="mt-4 flex flex-wrap gap-2.5">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Enter Token ID (e.g., GEN-101, BNK-101, PRI-101)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 font-mono text-sm font-semibold uppercase text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60"
          >
            {loading ? 'Looking up...' : 'Track Live Status'}
          </button>
          <button
            type="button"
            onClick={handleTestBrowserAlert}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Bell className="h-3.5 w-3.5 text-sky-600" />
            Test Alert
          </button>
        </form>

        {/* Quick-Track Active Tokens */}
        {quickPickTokens.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-400">
              Quick track active tokens:
            </span>
            {quickPickTokens.map((tok) => {
              const isSelected = activeTokenId.toUpperCase() === tok.tokenNumber.toUpperCase();
              return (
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => handleQuickSelectToken(tok.tokenNumber)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                    isSelected
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-navy-900 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <span>{tok.tokenNumber}</span>
                  <span className="font-sans text-[10px] font-normal opacity-80">
                    {tok.status}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Error / Loading / Empty / Live Tracking Grid */}
      {errorMsg && (
        <ErrorState
          title="Token Lookup Failed"
          message={errorMsg}
          retryLabel={quickPickTokens[0] ? `Load ${quickPickTokens[0].tokenNumber}` : 'Retry'}
          onRetry={() => {
            if (quickPickTokens[0]) {
              handleQuickSelectToken(quickPickTokens[0].tokenNumber);
            } else if (activeTokenId) {
              void fetchSnapshot(activeTokenId);
            }
          }}
        />
      )}

      {loading && !trackingSnapshot && <TrackingHeroSkeleton />}

      {!loading && !trackingSnapshot && !errorMsg && (
        <EmptyState
          icon={Search}
          title="Enter your digital token number"
          description="Type a Token ID such as GEN-101 above or pick an active token chip to watch live queue position, estimated waiting time, and real-time notifications."
          actionLabel={quickPickTokens[0] ? `Track ${quickPickTokens[0].tokenNumber}` : undefined}
          onAction={
            quickPickTokens[0]
              ? () => handleQuickSelectToken(quickPickTokens[0].tokenNumber)
              : undefined
          }
        />
      )}

      {/* Main Live Tracking Grid */}
      {trackingSnapshot && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Live Token Status Hero & Progress Stepper */}
          <div className="space-y-5 xl:col-span-7">
            {/* Dynamic Status Spotlight Banner */}
            {trackingSnapshot.token.status === 'Called' && (
              <div className="rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-600 to-teal-700 p-5 text-white shadow-lg animate-pulse">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
                      <BellRing className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-100">
                        {trackingSnapshot.token.recallCount > 0
                          ? `Recalled (${trackingSnapshot.token.recallCount}x) — Immediate Call`
                          : 'Your Token Is Called!'}
                      </p>
                      <h3 className="text-xl font-extrabold">
                        Proceed to Counter {trackingSnapshot.token.counterCode ?? 'Service Desk'}
                      </h3>
                    </div>
                  </div>
                  <span className="rounded-xl bg-white px-4 py-2 font-mono text-2xl font-black text-emerald-800">
                    {trackingSnapshot.token.counterCode ?? 'DESK'}
                  </span>
                </div>
              </div>
            )}

            {trackingSnapshot.turnApproaching && trackingSnapshot.token.status === 'Waiting' && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-amber-800">
                      Turn Approaching Soon
                    </p>
                    <p className="text-xs font-medium text-amber-900">
                      You are <strong>#{trackingSnapshot.token.queuePosition}</strong> in line (~
                      {Math.max(1, Math.round(trackingSnapshot.token.predictedWaitMin))} min wait).
                      Please stay ready near the service counters.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {trackingSnapshot.token.status === 'Completed' && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900 shadow-sm">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-extrabold">
                      Service Completed — Thank You for Visiting SmartQ!
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-800">
                      Token <strong>{trackingSnapshot.token.tokenNumber}</strong> was completed at{' '}
                      {trackingSnapshot.token.completedAt
                        ? formatClockTime(trackingSnapshot.token.completedAt)
                        : 'just now'}
                      {trackingSnapshot.token.actualWaitMin !== null
                        ? ` (Total wait: ${trackingSnapshot.token.actualWaitMin.toFixed(1)} min)`
                        : '.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Main Token Card */}
            <div className="overflow-hidden rounded-3xl border border-navy-700 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-850 p-6 text-white shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div>
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                    <MapPin className="h-3.5 w-3.5" />
                    {trackingSnapshot.venueName}
                  </div>
                  <div className="mt-2 flex items-baseline gap-3">
                    <span className="font-mono text-5xl font-black tracking-tight">
                      {trackingSnapshot.token.tokenNumber}
                    </span>
                    <StatusBadge
                      label={trackingSnapshot.token.priority.toUpperCase()}
                      tone={getPriorityTone(trackingSnapshot.token.priority)}
                    />
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-slate-200">
                    {trackingSnapshot.token.visitorName} •{' '}
                    <span className="text-sky-200">
                      {trackingSnapshot.token.serviceCategory}
                    </span>
                  </p>
                </div>

                <StatusBadge
                  label={trackingSnapshot.token.status}
                  tone={getTokenStatusTone(trackingSnapshot.token.status)}
                  pulse={
                    trackingSnapshot.token.status === 'Waiting' ||
                    trackingSnapshot.token.status === 'Called' ||
                    trackingSnapshot.token.status === 'Serving'
                  }
                  size="md"
                />
              </div>

              {/* 4 Key Visitor Metrics */}
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Hash className="h-3 w-3" />
                    Queue Position
                  </p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-sky-300 tabular-nums">
                    {trackingSnapshot.token.status === 'Waiting' &&
                    trackingSnapshot.token.queuePosition > 0
                      ? `#${trackingSnapshot.token.queuePosition}`
                      : trackingSnapshot.token.counterCode
                        ? trackingSnapshot.token.counterCode
                        : 'Done'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {trackingSnapshot.token.status === 'Waiting'
                      ? `${trackingSnapshot.peopleAhead} ahead of you`
                      : trackingSnapshot.token.status}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Clock className="h-3 w-3" />
                    Est. Wait Time
                  </p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-300 tabular-nums">
                    {trackingSnapshot.token.status === 'Waiting'
                      ? formatMinutes(trackingSnapshot.token.predictedWaitMin)
                      : '0m'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Updated live via WS
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Now Serving
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-white">
                    {trackingSnapshot.currentlyServingToken ?? 'Idle'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {trackingSnapshot.currentlyServingCounter
                      ? `Counter ${trackingSnapshot.currentlyServingCounter}`
                      : trackingSnapshot.token.serviceType}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Assigned Desk
                  </p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-amber-300">
                    {trackingSnapshot.token.counterCode ?? 'Pending'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Issued {formatClockTime(trackingSnapshot.token.issuedAt)}
                  </p>
                </div>
              </div>

              {/* Stage Progress Stepper */}
              <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Live Queue Milestone Progress
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {PROGRESS_STEPS.map((step, idx) => {
                    const reached = idx <= activeStepIdx;
                    return (
                      <div key={step.key} className="flex flex-col items-center text-center">
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                            reached
                              ? 'bg-sky-400 text-navy-950 shadow-sm shadow-sky-400/30'
                              : 'bg-white/10 text-slate-400'
                          }`}
                        >
                          {idx + 1}
                        </div>
                        <span
                          className={`mt-1.5 text-[10px] font-semibold leading-tight ${
                            reached ? 'text-white' : 'text-slate-400'
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Right: In-App Notification Feed + Optional Future SMS/WhatsApp Extensions */}
          <div className="space-y-5 xl:col-span-5">
            {/* In-App Notification Feed */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-navy-900" />
                  <h3 className="text-sm font-bold text-navy-900">
                    In-App Notifications
                  </h3>
                  {trackingSnapshot.unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {trackingSnapshot.unreadCount} new
                    </span>
                  )}
                </div>

                {trackingSnapshot.unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:text-sky-800"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                )}
              </div>

              <div className="mt-3 max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
                {trackingSnapshot.notifications.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                    <UserCheck className="mx-auto mb-1.5 h-5 w-5 text-slate-400" />
                    You are currently #{trackingSnapshot.token.queuePosition || '—'} in queue.
                    You will receive an automatic alert when your turn enters the top{' '}
                    {trackingSnapshot.approachingThresholdPositions} positions or when called.
                  </div>
                ) : (
                  trackingSnapshot.notifications.map((notif) => (
                    <div
                      key={`${notif.id}-${notif.eventType}`}
                      className={`rounded-xl border p-3.5 transition ${
                        notif.isRead
                          ? 'border-slate-200/80 bg-slate-50/50'
                          : 'border-sky-200 bg-sky-50/60 shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {getNotificationIcon(notif.eventType)}
                          <span className="text-xs font-bold text-navy-900">
                            {notif.title}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400">
                          {formatClockTime(notif.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {notif.message}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Notification Channels & Optional Future SMS / WhatsApp Extensions */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-sky-600" />
                  <h3 className="text-sm font-bold text-navy-900">
                    Notification Channels &amp; Extensions
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  Extensible Architecture
                </span>
              </div>

              <div className="space-y-2.5">
                {trackingSnapshot.channels.map((ch) => (
                  <div
                    key={ch.channel}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-navy-900">{ch.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            ch.isFutureExtension
                              ? 'bg-slate-200/80 text-slate-600'
                              : ch.channel === 'browser_push' &&
                                  browserPermission !== 'granted'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {ch.isFutureExtension
                            ? 'Optional Future Extension'
                            : ch.channel === 'browser_push'
                              ? browserPermission === 'granted'
                                ? 'Active (Granted)'
                                : `Browser: ${browserPermission}`
                              : 'Active'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{ch.description}</p>
                    </div>

                    {(ch.channel === 'sms' || ch.channel === 'whatsapp') && (
                      <button
                        type="button"
                        onClick={() =>
                          void handlePreviewExtension(ch.channel as 'sms' | 'whatsapp')
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-100"
                      >
                        <Send className="h-3 w-3 text-sky-600" />
                        Preview
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {extensionPreview && (
                <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-navy-900">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-sky-700" />
                      {extensionPreview.channel.toUpperCase()} Extension Payload Preview
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      To: {extensionPreview.recipientHint}
                    </span>
                  </div>
                  <p className="mt-1.5 rounded-lg bg-white px-3 py-2 font-mono text-[11px] text-slate-800 ring-1 ring-sky-200/80">
                    {extensionPreview.renderedMessage}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-600">{extensionPreview.note}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {settings.aiVisitorSupportEnabled && (
        <VisitorSupportAssistant
          venueId={activeVenue.id}
          venueName={activeVenue.shortName}
          tokenId={trackingSnapshot?.token.tokenNumber || activeTokenId || undefined}
        />
      )}
    </div>
  );
};
