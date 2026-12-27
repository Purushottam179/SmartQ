import React from 'react';
import {
  Activity,
  BarChart3,
  BellRing,
  ChevronLeft,
  ChevronRight,
  Cpu,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MonitorCheck,
  Radio,
  Settings,
  Sparkles,
  TicketPlus,
  Tv,
  Users,
  X,
} from 'lucide-react';
import { useSmartQ } from '../../context/SmartQContext';
import { canRoleAccessTab, ROLE_DISPLAY_META } from '../../services/authService';
import { NavigationTab } from '../../types';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemConfig {
  id: NavigationTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeTone?: 'sky' | 'amber' | 'emerald';
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const {
    currentUser,
    logoutSession,
    activeTab,
    setActiveTab,
    metrics,
    iotNodes,
    alerts,
    liveSimulation,
  } = useSmartQ();

  const onlineNodes = iotNodes.filter((n) => n.status === 'Online').length;

  const rawSections: { title: string; items: NavItemConfig[] }[] = [
    {
      title: 'Operations',
      items: [
        { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
        {
          id: 'live-queue',
          label: 'Live Queue Monitor',
          icon: Activity,
          badge: metrics.waitingVisitors > 0 ? metrics.waitingVisitors : undefined,
          badgeTone: alerts.length > 0 ? 'amber' : 'sky',
        },
        { id: 'token-generation', label: 'Token Generation', icon: TicketPlus },
        { id: 'track-token', label: 'Visitor Token Tracker', icon: BellRing },
        {
          id: 'counters',
          label:
            currentUser?.role === 'counter_operator'
              ? 'My Counter Desk'
              : 'Counter Management',
          icon: MonitorCheck,
          badge: `${metrics.activeCounters}/${metrics.totalCounters}`,
          badgeTone: 'emerald',
        },
        { id: 'visitors', label: 'Visitor Management', icon: Users },
      ],
    },
    {
      title: 'Intelligence & IoT',
      items: [
        { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
        {
          id: 'iot',
          label: 'IoT Device Monitor',
          icon: Cpu,
          badge: `${onlineNodes}/${iotNodes.length}`,
          badgeTone: onlineNodes === iotNodes.length ? 'emerald' : 'amber',
        },
        {
          id: 'ai-copilot',
          label: 'AI Queue Copilot',
          icon: Sparkles,
        },
      ],
    },
    {
      title: 'System & Displays',
      items: [
        { id: 'display-board', label: 'Lobby TV Display', icon: Tv },
        { id: 'users', label: 'Users & Roles', icon: KeyRound },
        { id: 'settings', label: 'Admin Settings', icon: Settings },
      ],
    },
  ];

  const sections = rawSections
    .map((sec) => ({
      ...sec,
      items: sec.items.filter((item) => canRoleAccessTab(currentUser?.role, item.id)),
    }))
    .filter((sec) => sec.items.length > 0);

  const handleSelect = (tab: NavigationTab) => {
    setActiveTab(tab);
    onCloseMobile();
  };

  const renderBadge = (item: NavItemConfig) => {
    if (item.badge === undefined) return null;
    const toneMap = {
      sky: 'bg-sky-500/20 text-sky-300 border-sky-400/25',
      amber: 'bg-amber-500/20 text-amber-300 border-amber-400/25',
      emerald: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/25',
    };
    return (
      <span
        className={`ml-auto rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
          toneMap[item.badgeTone ?? 'sky']
        }`}
      >
        {item.badge}
      </span>
    );
  };

  const content = (
    <div className="flex h-full flex-col bg-gradient-to-b from-navy-950 via-navy-900 to-navy-850 text-slate-200 select-none">
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-lg shadow-sky-500/25">
            <Radio className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-white">SmartQ</span>
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/20">
                  IoT
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-400">Intelligent Queue OS</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white lg:flex"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Sections */}
      <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {sections.map((section) => (
          <div key={section.title}>
            {!collapsed && (
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400/80">
                {section.title}
              </p>
            )}
            <div className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                      isActive
                        ? 'bg-gradient-to-r from-sky-500/20 to-blue-600/15 text-white shadow-sm ring-1 ring-sky-400/30'
                        : 'text-slate-300/85 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive ? 'text-sky-300' : 'text-slate-400 group-hover:text-slate-200'
                      }`}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                    {!collapsed && renderBadge(item)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Edge Status & Operator Footer */}
      <div className="border-t border-white/10 p-3">
        {!collapsed ? (
          <div className="space-y-3">
            {currentUser?.role === 'counter_operator' ? (
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Operator Scope
                </p>
                <p className="mt-1 font-mono text-xs font-bold text-emerald-300">
                  {currentUser.assignedCounterId ?? 'Assigned Desk'}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">MQTT Edge Broker</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                    <span className="relative flex h-2 w-2">
                      {liveSimulation && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      )}
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                    {liveSimulation ? 'Streaming' : 'Paused'}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-300">
                  {onlineNodes}/{iotNodes.length} ESP32 nodes active
                </p>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-xs font-bold text-sky-300 ring-1 ring-sky-400/30">
                  {(currentUser?.fullName ?? 'SQ').slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {currentUser?.fullName ?? 'Guest'}
                  </p>
                  <p className="truncate text-[11px] text-sky-300">
                    {currentUser ? ROLE_DISPLAY_META[currentUser.role].label : 'Public'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void logoutSession()}
                title="Sign Out"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/20 hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 py-1">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                liveSimulation ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              title={liveSimulation ? 'MQTT Streaming' : 'Stream Paused'}
            />
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/20 text-[11px] font-bold text-sky-300">
              OA
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed/Collapsible Sidebar */}
      <aside
        className={`no-print hidden shrink-0 border-r border-navy-800 transition-all duration-200 lg:block ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{content}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/65 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] shadow-2xl">{content}</div>
        </div>
      )}
    </>
  );
};
