import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Search,
  ShieldAlert,
  Smartphone,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  StatusBadge,
  getPriorityTone,
  getTokenStatusTone,
} from '../components/common/StatusBadge';
import { ActiveQueueTable } from '../components/queue/ActiveQueueTable';
import { useSmartQ } from '../context/SmartQContext';
import { CheckInSource, PriorityLevel } from '../types';
import {
  formatClockTime,
  formatMinutes,
  getPriorityLabel,
  getTokenStatusLabel,
} from '../utils/formatters';

export const VisitorsPage: React.FC = () => {
  const {
    activeVenue,
    tokens,
    skipToken,
    recallToken,
    transferTokenStage,
    updateTokenPriority,
    updateTokenNotes,
    updateTokenStatus,
    setActiveTab,
    notify,
  } = useSmartQ();

  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | CheckInSource>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | PriorityLevel>('ALL');
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(tokens[0]?.id ?? null);
  const [notesDraft, setNotesDraft] = useState('');

  const filteredVisitors = useMemo(() => {
    return tokens.filter((t) => {
      const matchesQuery =
        !query.trim() ||
        t.visitorName.toLowerCase().includes(query.toLowerCase()) ||
        t.tokenNumber.toLowerCase().includes(query.toLowerCase()) ||
        t.phoneMasked.toLowerCase().includes(query.toLowerCase());
      const matchesSource = sourceFilter === 'ALL' || t.source === sourceFilter;
      const matchesPriority = priorityFilter === 'ALL' || t.priority === priorityFilter;
      return matchesQuery && matchesSource && matchesPriority;
    });
  }, [tokens, query, sourceFilter, priorityFilter]);

  const selectedVisitor = useMemo(
    () =>
      filteredVisitors.find((t) => t.id === selectedTokenId) ?? filteredVisitors[0] ?? null,
    [filteredVisitors, selectedTokenId]
  );

  useEffect(() => {
    setNotesDraft(selectedVisitor?.notes ?? '');
  }, [selectedVisitor?.id, selectedVisitor?.notes]);

  const priorityCount = tokens.filter((t) => t.priority !== 'standard').length;
  const mobileOrKioskCount = tokens.filter(
    (t) => t.source === 'mobile' || t.source === 'kiosk'
  ).length;

  const handleExportCsv = () => {
    const header = [
      'Token',
      'Visitor',
      'Service',
      'Priority',
      'Status',
      'Source',
      'Counter',
      'PredictedWaitMin',
    ];
    const rows = filteredVisitors.map((t) => [
      t.tokenNumber,
      `"${t.visitorName}"`,
      t.serviceType,
      t.priority,
      t.status,
      t.source,
      t.counterCode ?? '',
      String(t.predictedWaitMin),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smartq-visitors-${activeVenue.code}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify('Visitor log exported', `Downloaded ${filteredVisitors.length} records`, 'success');
  };

  const transferTargets = selectedVisitor
    ? activeVenue.services.filter((s) => s.code !== selectedVisitor.serviceType)
    : [];

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Visitor Directory Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Users className="h-4 w-4 text-navy-800" />
            Tracked Sessions Today
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {tokens.length}
          </p>
          <p className="mt-1 text-xs text-slate-400">Active & completed digital tickets</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <ShieldAlert className="h-4 w-4 text-amber-500" />
            Priority / Urgent Cases
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {priorityCount}
          </p>
          <p className="mt-1 text-xs text-slate-400">Emergency & senior fast-lane routing</p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Smartphone className="h-4 w-4 text-sky-600" />
            Self-Service Adoption
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-navy-900 tabular-nums">
            {tokens.length > 0 ? Math.round((mobileOrKioskCount / tokens.length) * 100) : 0}%
          </p>
          <p className="mt-1 text-xs text-slate-400">Kiosk & Mobile QR check-ins</p>
        </div>
      </div>

      {/* Filter & Export Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search visitor name, phone, or token..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'ALL' | CheckInSource)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-900 outline-none"
          >
            <option value="ALL">All Channels</option>
            <option value="kiosk">Self-Service Kiosk</option>
            <option value="mobile">Mobile QR</option>
            <option value="reception">Reception Desk</option>
            <option value="walk-in">Sensor Walk-in</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | PriorityLevel)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-900 outline-none"
          >
            <option value="ALL">All Priorities</option>
            <option value="emergency">Urgent / Critical</option>
            <option value="priority">Priority / Senior</option>
            <option value="standard">Standard</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('token-generation')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <UserPlus className="h-3.5 w-3.5 text-sky-300" />
            Check-in Visitor
          </button>
        </div>
      </div>

      {/* Directory Table + Visitor Journey Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <ActiveQueueTable
            tokens={filteredVisitors}
            selectedTokenId={selectedVisitor?.id}
            emptyActionLabel={
              query || sourceFilter !== 'ALL' || priorityFilter !== 'ALL'
                ? 'Reset Visitor Filters'
                : undefined
            }
            onEmptyAction={() => {
              setQuery('');
              setSourceFilter('ALL');
              setPriorityFilter('ALL');
            }}
            onSelectToken={(t) => setSelectedTokenId(t.id)}
            onSkipToken={(tokId) => {
              void skipToken(tokId);
            }}
            onRecallToken={(tokId) => {
              void recallToken(tokId);
            }}
            onUpgradePriority={(tokId, p) => {
              void updateTokenPriority(tokId, p);
            }}
            onChangeStatus={(tokId, st) => {
              void updateTokenStatus(tokId, st);
            }}
          />
        </div>

        {/* Visitor Journey Inspector */}
        <div className="xl:col-span-4">
          {selectedVisitor ? (
            <div className="sticky top-24 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="font-mono text-xs font-bold text-sky-700">
                    {selectedVisitor.tokenNumber}
                  </span>
                  <h3 className="mt-0.5 text-base font-bold text-navy-900">
                    {selectedVisitor.visitorName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedVisitor.phoneMasked} • Channel: {selectedVisitor.source}
                  </p>
                </div>
                <StatusBadge
                  label={getTokenStatusLabel(selectedVisitor.status)}
                  tone={getTokenStatusTone(selectedVisitor.status)}
                  pulse={selectedVisitor.status === 'Serving' || selectedVisitor.status === 'Called'}
                />
              </div>

              {/* Journey Timeline */}
              <div className="mt-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Visitor Journey Timeline
                </p>
                <div className="mt-3 space-y-3 border-l-2 border-slate-200 pl-4">
                  <div className="relative">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-navy-900 ring-2 ring-white" />
                    <p className="text-xs font-semibold text-navy-900">Ticket Issued</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {formatClockTime(selectedVisitor.issuedAt)} • {selectedVisitor.serviceCategory}
                    </p>
                  </div>

                  <div className="relative">
                    <span
                      className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                        selectedVisitor.calledAt ? 'bg-sky-500' : 'bg-slate-300'
                      }`}
                    />
                    <p className="text-xs font-semibold text-navy-900">
                      {selectedVisitor.calledAt
                        ? 'Assigned to Counter'
                        : selectedVisitor.status === 'Cancelled'
                          ? 'Cancelled'
                          : `Queue Position #${selectedVisitor.queuePosition}`}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {selectedVisitor.calledAt
                        ? `${formatClockTime(selectedVisitor.calledAt)} • Counter ${selectedVisitor.counterCode ?? 'Desk'}`
                        : `Est. Wait: ${formatMinutes(selectedVisitor.predictedWaitMin)}`}
                    </p>
                  </div>

                  <div className="relative">
                    <span
                      className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                        selectedVisitor.completedAt ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                    <p className="text-xs font-semibold text-navy-900">Service Completion</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {selectedVisitor.completedAt
                        ? `${formatClockTime(selectedVisitor.completedAt)} • Actual wait ${selectedVisitor.actualWaitMin ?? selectedVisitor.predictedWaitMin}m`
                        : 'Pending session completion'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Priority & Stage Actions */}
              <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">Priority Tier</span>
                  <StatusBadge
                    label={getPriorityLabel(selectedVisitor.priority)}
                    tone={getPriorityTone(selectedVisitor.priority)}
                  />
                </div>

                {selectedVisitor.status === 'Waiting' && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['standard', 'priority', 'emergency'] as PriorityLevel[]).map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => updateTokenPriority(selectedVisitor.tokenNumber, tier)}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold capitalize transition ${
                          selectedVisitor.priority === tier
                            ? 'border-navy-900 bg-navy-900 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {tier}
                      </button>
                    ))}
                  </div>
                )}

                {transferTargets.length > 0 &&
                  selectedVisitor.status !== 'Completed' &&
                  selectedVisitor.status !== 'Skipped' &&
                  selectedVisitor.status !== 'Cancelled' && (
                    <button
                      type="button"
                      onClick={() =>
                        transferTokenStage(selectedVisitor.tokenNumber, transferTargets[0].code)
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5 text-sky-600" />
                      Route Stage → {transferTargets[0].name}
                    </button>
                  )}
              </div>

              {/* Operational Notes */}
              <div className="mt-4 border-t border-slate-100 pt-4">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <FileText className="h-3.5 w-3.5 text-slate-400" />
                  Operational Notes
                </label>
                <textarea
                  rows={2}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Add triage, document, or accessibility notes..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => updateTokenNotes(selectedVisitor.tokenNumber, notesDraft)}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-bold text-white hover:bg-navy-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-sky-300" />
                  Save Visitor Notes
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Clock className="h-7 w-7 text-slate-300" />
              <p className="mt-2 text-xs font-semibold text-slate-600">
                Select a visitor row to inspect journey details
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
