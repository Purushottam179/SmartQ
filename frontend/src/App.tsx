import React, { useState } from 'react';
import { ArrowLeft, Radio } from 'lucide-react';
import { Navbar } from './components/common/Navbar';
import { Sidebar } from './components/common/Sidebar';
import { ToastContainer } from './components/common/ToastContainer';
import { SmartQProvider, useSmartQ } from './context/SmartQContext';
import { AICopilotPage } from './pages/AICopilotPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CounterStaffPage } from './pages/CounterStaffPage';
import { DashboardPage } from './pages/DashboardPage';
import { IoTMonitoringPage } from './pages/IoTMonitoringPage';
import { KioskPage } from './pages/KioskPage';
import { LiveQueuePage } from './pages/LiveQueuePage';
import { LoginPage } from './pages/LoginPage';
import { PublicDisplayPage } from './pages/PublicDisplayPage';
import { SettingsPage } from './pages/SettingsPage';
import { TokenTrackingPage } from './pages/TokenTrackingPage';
import { UsersAccessPage } from './pages/UsersAccessPage';
import { VisitorsPage } from './pages/VisitorsPage';
import { canRoleAccessTab, defaultTabForRole } from './services/authService';

const MainShell: React.FC = () => {
  const {
    currentUser,
    authLoading,
    publicGuestMode,
    setPublicGuestMode,
    activeTab,
    isTvFullScreen,
    isTrackFullScreen,
  } = useSmartQ();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Public standalone Lobby Display Screen (?mode=tv)
  if (activeTab === 'display-board' && isTvFullScreen) {
    return (
      <div className="min-h-screen w-full bg-navy-950 text-white">
        <PublicDisplayPage />
        <ToastContainer />
      </div>
    );
  }

  // Public standalone Visitor Token Tracker (?mode=track)
  if (activeTab === 'track-token' && isTrackFullScreen) {
    return (
      <div className="min-h-screen w-full bg-slate-50 text-slate-900">
        <TokenTrackingPage />
        <ToastContainer />
      </div>
    );
  }

  // Public Self-Service Visitor Kiosk Guest Mode (opened from Login screen)
  if (!currentUser && publicGuestMode === 'kiosk') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <header className="border-b border-slate-200 bg-white px-6 py-3.5 shadow-sm">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy-900 text-sky-300">
                <Radio className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-navy-900">SmartQ Self-Service Kiosk</p>
                <p className="text-[11px] text-slate-500">
                  Public Citizen Ticket Generation &amp; Live Tracking
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPublicGuestMode(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-navy-900 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Staff Sign In
            </button>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <KioskPage />
        </main>
        <ToastContainer />
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950 text-white">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-300">
            <Radio className="h-6 w-6 animate-pulse" />
          </div>
          <p className="mt-3 text-sm font-semibold">Verifying SmartQ session...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginPage />
        <ToastContainer />
      </>
    );
  }

  const effectiveTab = canRoleAccessTab(currentUser.role, activeTab)
    ? activeTab
    : defaultTabForRole(currentUser.role);

  const renderPage = () => {
    switch (effectiveTab) {
      case 'dashboard':
        return <DashboardPage />;
      case 'live-queue':
        return <LiveQueuePage />;
      case 'token-generation':
        return <KioskPage />;
      case 'track-token':
        return <TokenTrackingPage />;
      case 'counters':
        return <CounterStaffPage />;
      case 'visitors':
        return <VisitorsPage />;
      case 'analytics':
        return <AnalyticsPage />;
      case 'iot':
        return <IoTMonitoringPage />;
      case 'ai-copilot':
        return <AICopilotPage />;
      case 'settings':
        return <SettingsPage />;
      case 'users':
        return <UsersAccessPage />;
      case 'display-board':
        return <PublicDisplayPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar onOpenMobileMenu={() => setMobileMenuOpen(true)} />
        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {renderPage()}
        </main>
      </div>

      <ToastContainer />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <SmartQProvider>
      <MainShell />
    </SmartQProvider>
  );
};

export default App;
