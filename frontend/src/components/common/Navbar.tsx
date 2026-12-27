import React, { useState } from 'react';
import {
  Bell,
  Building2,
  Database,
  Hospital,
  Landmark,
  LogOut,
  Menu,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  TicketPlus,
  TrainFront,
  Tv,
} from 'lucide-react';
import { useSmartQ } from '../../context/SmartQContext';
import { canRoleAccessTab, ROLE_DISPLAY_META } from '../../services/authService';
import { DomainType, NavigationTab } from '../../types';
import { formatClockTime } from '../../utils/formatters';

interface NavbarProps {
  onOpenMobileMenu: () => void;
}

const TAB_TITLES: Record<NavigationTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Operations Overview',
    subtitle: 'Real-time queue telemetry, ML wait forecasting & counter capacity',
  },
  'live-queue': {
    title: 'Live Queue Monitoring',
    subtitle: 'Priority-ordered tickets, active counters & physical lane pressure',
  },
  'token-generation': {
    title: 'Digital Token Generation',
    subtitle: 'Self-service kiosk & reception ticket issuance with printable digital receipt',
  },
  'track-token': {
    title: 'Visitor Token Tracker & Alerts',
    subtitle: 'Live visitor queue position, turn-approaching alerts & browser notifications',
  },
  counters: {
    title: 'Counter Management',
    subtitle: 'Assign visitors, manage staff sessions, and balance service lanes',
  },
  visitors: {
    title: 'Visitor Management',
    subtitle: 'End-to-end visitor directory, check-in channels & stage transfers',
  },
  analytics: {
    title: 'Analytics & Reports',
    subtitle: 'Footfall insights, SLA compliance & Scikit-learn model accuracy',
  },
  iot: {
    title: 'IoT Device Monitoring',
    subtitle: 'ESP32 MQTT nodes, dual-IR footfall gates & HC-SR04 ultrasonic sensors',
  },
  'ai-copilot': {
    title: 'AI Operations Copilot',
    subtitle: 'Gemini LLM queue insights grounded in live SQLite, ML & IoT telemetry',
  },
  settings: {
    title: 'Admin Settings',
    subtitle: 'SLA thresholds, ML engine parameters, MQTT broker & kiosk preferences',
  },
  users: {
    title: 'Staff Users & Access Control',
    subtitle: 'Role-based permissions for Super Admin, Queue Manager & Counter Operator',
  },
  'display-board': {
    title: 'Lobby TV Display',
    subtitle: 'Public waiting-area signage synced with live counter calls',
  },
};

function DomainIcon({ domain }: { domain: DomainType }) {
  if (domain === 'hospital') return <Hospital className="h-4 w-4 text-sky-600" />;
  if (domain === 'bank') return <Landmark className="h-4 w-4 text-sky-600" />;
  if (domain === 'railway') return <TrainFront className="h-4 w-4 text-sky-600" />;
  return <Building2 className="h-4 w-4 text-sky-600" />;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenMobileMenu }) => {
  const {
    currentUser,
    logoutSession,
    venues,
    activeVenue,
    setActiveVenueId,
    activeTab,
    setActiveTab,
    liveSimulation,
    setLiveSimulation,
    simulatorStatus,
    configureSimulator,
    backendConnected,
    venueLoading,
    refreshData,
    wsConnected,
    lastUpdatedAt,
    venueNotifications,
    openTokenTracker,
  } = useSmartQ();

  const [notifOpen, setNotifOpen] = useState(false);
  const unreadNotifs = venueNotifications.filter((n) => !n.isRead);

  const meta = TAB_TITLES[activeTab];

  return (
    <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Left: Mobile Drawer Trigger + Page Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight text-navy-900 sm:text-xl">
              {meta.title}
            </h1>
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              {activeVenue.name} • {meta.subtitle}
            </p>
          </div>
        </div>

        {/* Right: DB Sync Badge, Venue Switcher, Live Pulse Toggle, Quick Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* SQLite Backend + WebSocket Connectivity Badge */}
          <span
            className={`hidden items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold md:inline-flex ${
              wsConnected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : backendConnected
                  ? 'border-sky-200 bg-sky-50 text-sky-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
            title={
              wsConnected
                ? 'Real-time WebSocket synchronized with FastAPI + SQLite'
                : backendConnected
                  ? 'Connected to FastAPI + SQLite REST backend'
                  : 'Backend offline — running interactive local preview'
            }
          >
            <Database className="h-3.5 w-3.5" />
            {wsConnected ? 'WS Synced' : backendConnected ? 'SQLite API' : 'Local Mode'}
          </span>

          {/* Venue Selector */}
          <div className="relative flex items-center rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 shadow-sm transition focus-within:border-navy-700 focus-within:ring-2 focus-within:ring-sky-500/20">
            <DomainIcon domain={activeVenue.domain} />
            <select
              value={activeVenue.id}
              onChange={(e) => setActiveVenueId(e.target.value)}
              aria-label="Select venue"
              className="ml-2 bg-transparent pr-2 text-xs font-semibold text-navy-900 outline-none sm:text-sm"
            >
              {venues.map((venue) => (
                <option key={venue.id} value={venue.id}>
                  {venue.shortName}
                </option>
              ))}
            </select>
          </div>

          {/* Live Stream Toggle (Super Admin controls backend simulator; others view live sync time) */}
          {currentUser?.role === 'super_admin' ? (
            <button
              type="button"
              onClick={() => {
                const nextRunning = !liveSimulation;
                setLiveSimulation(nextRunning);
                if (backendConnected && simulatorStatus.mode === 'simulation') {
                  void configureSimulator({ mode: 'simulation', running: nextRunning });
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                liveSimulation
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70'
                  : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
              title="Toggle real-time simulation & telemetry stream"
            >
              {liveSimulation ? (
                <PauseCircle className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <PlayCircle className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span className="hidden md:inline">{liveSimulation ? 'Live' : 'Paused'}</span>
              <span className="hidden font-mono text-[11px] opacity-80 xl:inline">
                • {formatClockTime(lastUpdatedAt)}
              </span>
            </button>
          ) : (
            <span className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 md:inline-flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Synced • {formatClockTime(lastUpdatedAt)}
            </span>
          )}

          {/* Lobby TV Quick Launch */}
          <button
            type="button"
            onClick={() => setActiveTab('display-board')}
            className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 sm:inline-flex"
          >
            <Tv className="h-3.5 w-3.5 text-navy-800" />
            <span>TV Board</span>
          </button>

          {/* Manual Data Sync Button */}
          <button
            type="button"
            onClick={() => void refreshData()}
            aria-label="Refresh queue state"
            title="Synchronize queue data now"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-navy-800 ${venueLoading ? 'animate-spin text-sky-600' : ''}`}
            />
          </button>

          {/* In-App Notification Bell Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="In-app visitor notifications"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Bell className="h-4 w-4 text-navy-800" />
              {unreadNotifs.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white">
                  {unreadNotifs.length > 9 ? '9+' : unreadNotifs.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setNotifOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 z-50 mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl animate-fade-in-up">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-bold text-navy-900">
                      Visitor Notifications ({venueNotifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        openTokenTracker();
                      }}
                      className="text-[11px] font-semibold text-sky-700 hover:text-sky-800"
                    >
                      Open Tracker
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto scrollbar-thin">
                    {venueNotifications.length === 0 ? (
                      <p className="py-5 text-center text-xs text-slate-500">
                        All caught up — no active token alerts yet.
                      </p>
                    ) : (
                      venueNotifications.slice(0, 8).map((n) => (
                        <button
                          key={`${n.id}-${n.tokenId}`}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            openTokenTracker(n.tokenId);
                          }}
                          className="block w-full rounded-xl border border-slate-100 bg-slate-50/80 p-2.5 text-left transition hover:border-sky-200 hover:bg-sky-50/60"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-navy-900">
                              {n.title}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {formatClockTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                            {n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Primary Issue Token CTA */}
          {canRoleAccessTab(currentUser?.role, 'token-generation') && (
            <button
              type="button"
              onClick={() => setActiveTab('token-generation')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-navy-800 active:scale-[0.99] sm:text-sm"
            >
              <TicketPlus className="h-4 w-4 text-sky-300" />
              <span className="hidden sm:inline">Issue Token</span>
            </button>
          )}

          {/* Authenticated User & Sign Out */}
          {currentUser && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1">
              <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />
              <span className="hidden text-xs font-bold text-navy-900 sm:inline">
                {currentUser.username}
              </span>
              <span className="rounded-md bg-navy-900 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                {ROLE_DISPLAY_META[currentUser.role].shortLabel}
              </span>
              <button
                type="button"
                onClick={() => void logoutSession()}
                title="Logout"
                className="ml-0.5 rounded-lg p-1 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
