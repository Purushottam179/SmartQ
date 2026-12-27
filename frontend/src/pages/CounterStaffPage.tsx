import React, { useState } from 'react';
import { CheckCircle2, MonitorCheck, PauseCircle, Plus, PowerOff, X } from 'lucide-react';
import { EmptyState } from '../components/common/StateFeedback';
import { CounterControlPanel } from '../components/queue/CounterControlPanel';
import { useSmartQ } from '../context/SmartQContext';

export const CounterStaffPage: React.FC = () => {
  const {
    currentUser,
    activeVenue,
    counters,
    tokens,
    callNextToken,
    recallCounterToken,
    completeCounterToken,
    skipCounterToken,
    updateTokenStatus,
    toggleCounterStatus,
    transferTokenStage,
    addCounter,
  } = useSmartQ();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [operatorName, setOperatorName] = useState('');
  const [selectedServices, setSelectedServices] = useState<string[]>([]);

  const onlineCount = counters.filter((c) => c.status === 'online').length;
  const pausedCount = counters.filter((c) => c.status === 'paused').length;
  const offlineCount = counters.filter((c) => c.status === 'offline').length;
  const totalServed = counters.reduce((acc, c) => acc + c.servedToday, 0);
  const canManageAllCounters =
    currentUser?.role === 'super_admin' || currentUser?.role === 'queue_manager';

  const toggleService = (svcCode: string) => {
    setSelectedServices((prev) =>
      prev.includes(svcCode) ? prev.filter((item) => item !== svcCode) : [...prev, svcCode]
    );
  };

  const handleCreateCounter = async (e: React.FormEvent) => {
    e.preventDefault();
    await addCounter({
      code,
      name,
      operatorName,
      serviceTypes:
        selectedServices.length > 0
          ? selectedServices
          : [activeVenue.services[0]?.code ?? 'GEN'],
    });
    setCode('');
    setName('');
    setOperatorName('');
    setSelectedServices([]);
    setShowCreateForm(false);
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
        <div>
          <h2 className="text-sm font-bold text-navy-900">
            Service Desks & Staff Consoles — {activeVenue.shortName}
          </h2>
          <p className="text-xs text-slate-500">
            Call next per queue, recall visitors, complete sessions, or skip no-shows with
            conflict-safe locking
          </p>
        </div>

        {canManageAllCounters ? (
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800"
          >
            {showCreateForm ? (
              <X className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5 text-sky-300" />
            )}
            {showCreateForm ? 'Cancel' : 'Add Service Counter'}
          </button>
        ) : (
          <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-800">
            Assigned Counter: {currentUser?.assignedCounterId ?? 'None'}
          </span>
        )}
      </div>

      {/* Provision New Counter Drawer */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateCounter}
          className="rounded-2xl border border-sky-200 bg-white p-5 shadow-card animate-fade-in-up"
        >
          <h3 className="text-sm font-bold text-navy-900">Provision New Service Counter</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Counter Code</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g., BNK-02"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Desk Label</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Express Banking Window"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Assigned Staff</label>
              <input
                type="text"
                required
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                placeholder="e.g., Neha Kulkarni"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-semibold text-slate-700">
              Supported Service Categories
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {activeVenue.services.map((svc) => {
                const active = selectedServices.includes(svc.code);
                return (
                  <button
                    key={svc.code}
                    type="button"
                    onClick={() => toggleService(svc.code)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                      active
                        ? 'border-navy-900 bg-navy-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {svc.code} — {svc.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white hover:bg-navy-800"
            >
              <Plus className="h-3.5 w-3.5 text-sky-300" />
              Activate Counter
            </button>
          </div>
        </form>
      )}

      {/* Counter Fleet Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <MonitorCheck className="h-4 w-4 text-emerald-600" />
            Online Desks
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {onlineCount}{' '}
            <span className="text-sm font-medium text-slate-400">/ {counters.length}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <PauseCircle className="h-4 w-4 text-amber-500" />
            Standby / Paused
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {pausedCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <PowerOff className="h-4 w-4 text-rose-500" />
            Offline
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {offlineCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <CheckCircle2 className="h-4 w-4 text-sky-600" />
            Completed Today
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {totalServed}
          </p>
        </div>
      </div>

      {/* Counter Control Cards */}
      {counters.length === 0 ? (
        <EmptyState
          icon={MonitorCheck}
          title="No service counters configured"
          description={`No counters are assigned to ${activeVenue.shortName} yet.`}
          actionLabel={canManageAllCounters ? 'Add Service Counter' : undefined}
          onAction={canManageAllCounters ? () => setShowCreateForm(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {counters.map((counter) => {
            const isAssigned =
              canManageAllCounters || counter.id === currentUser?.assignedCounterId;
            const waitingEligibleCount = tokens.filter(
              (t) => t.status === 'Waiting' && counter.serviceTypes.includes(t.serviceType)
            ).length;

            const activeToken =
              tokens.find(
                (t) =>
                  t.tokenNumber === counter.currentTokenNumber &&
                  (t.status === 'Called' || t.status === 'Serving')
              ) ?? null;

            return (
              <div key={counter.id} className="relative">
                {!isAssigned && (
                  <div className="mb-2 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-100 px-3 py-1.5 text-[11px] font-semibold text-slate-600">
                    <span>View Only ({counter.code})</span>
                    <span>Operator restricted to assigned desk</span>
                  </div>
                )}
                <div className={!isAssigned ? 'pointer-events-none opacity-60' : undefined}>
                  <CounterControlPanel
                    counter={counter}
                    activeToken={activeToken}
                    waitingEligibleCount={waitingEligibleCount}
                    services={activeVenue.services}
                    onCallNext={(id, svcCat) => {
                      void callNextToken(id, svcCat);
                    }}
                    onRecall={(id) => {
                      void recallCounterToken(id);
                    }}
                    onComplete={(id) => {
                      void completeCounterToken(id);
                    }}
                    onSkip={(id) => {
                      void skipCounterToken(id);
                    }}
                    onUpdateTokenStatus={(tokNum, st) => {
                      void updateTokenStatus(tokNum, st);
                    }}
                    onToggleStatus={(id, st) => {
                      void toggleCounterStatus(id, st);
                    }}
                    onTransferStage={(tokNum, nextSvc) => {
                      void transferTokenStage(tokNum, nextSvc);
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
