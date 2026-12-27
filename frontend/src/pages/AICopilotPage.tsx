import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  Cpu,
  Gauge,
  Loader2,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { EmptyState } from '../components/common/StateFeedback';
import { StatusBadge, getCongestionTone } from '../components/common/StatusBadge';
import { useSmartQ } from '../context/SmartQContext';
import { aiService } from '../services/aiService';
import { AIChatMessage, AIChatResponse, AIStatusData } from '../types';

type FocusMode = 'general' | 'bottlenecks' | 'staffing' | 'iot';

interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  meta?: AIChatResponse;
}

const PRESET_PROMPTS: { label: string; focus: FocusMode; question: string }[] = [
  {
    label: 'Bottleneck Diagnosis',
    focus: 'bottlenecks',
    question:
      'Which service categories have bottlenecks right now and how should we clear long-wait tokens?',
  },
  {
    label: 'Counter Staffing Plan',
    focus: 'staffing',
    question:
      'Recommend which standby counters should open or rebalance based on current category compatibility.',
  },
  {
    label: 'IoT Surge Correlation',
    focus: 'iot',
    question:
      'Correlate live ESP32 IR occupancy and ultrasonic queue density with ML wait-time forecasts.',
  },
  {
    label: 'Executive Shift Brief',
    focus: 'general',
    question:
      'Provide a concise operational briefing covering waiting load, SLA risks, and priority queue health.',
  },
];

export const AICopilotPage: React.FC = () => {
  const { activeVenue, metrics, mlPrediction, optimizationReport, settings, notify } = useSmartQ();
  const [status, setStatus] = useState<AIStatusData | null>(null);
  const [focus, setFocus] = useState<FocusMode>('general');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void aiService
      .getStatus()
      .then((res) => setStatus(res))
      .catch(() => {});
  }, []);

  const handleAsk = async (rawQuestion: string, focusOverride?: FocusMode) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    const activeFocus = focusOverride ?? focus;
    const history: AIChatMessage[] = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: trimmed },
    ]);
    setQuestion('');
    setLoading(true);

    try {
      const response = await aiService.askOperationsInsights(activeVenue.id, {
        question: trimmed,
        focus: activeFocus,
        history,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: response.answer,
          meta: response,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to query AI Copilot API';
      notify('AI Insights failed', msg, 'warning');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header & Provider Status */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy-900 text-sky-300 shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-navy-900">
                SmartQ AI Operations Copilot ({activeVenue.shortName})
              </h2>
              <p className="text-xs text-slate-500">
                Natural-language queue intelligence grounded in real-time SQLite counters, ML
                forecasts, optimization rules &amp; IoT occupancy.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status && (
              <StatusBadge
                label={
                  status.configured
                    ? `Gemini Live API (${status.model})`
                    : 'Fallback Mode (Set GEMINI_API_KEY)'
                }
                tone={status.configured ? 'emerald' : 'amber'}
                pulse={status.configured}
              />
            )}
            <StatusBadge
              label={`${optimizationReport.congestionLevel} Congestion`}
              tone={getCongestionTone(optimizationReport.congestionLevel)}
            />
          </div>
        </div>

        {!settings.aiInsightsEnabled && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              AI Operations Copilot previews on the main dashboard are currently toggled off in Admin
              Settings, though direct analyst queries remain available here.
            </span>
          </div>
        )}
      </div>

      {/* Live Ground-Truth Context Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Waiting Queue</span>
            <Users className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-navy-900">
            {metrics.waitingVisitors}
          </p>
          <p className="text-[11px] text-slate-500">
            {metrics.activeCounters}/{metrics.totalCounters} desks active
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>ML Wait Forecast</span>
            <Gauge className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-navy-900">
            {mlPrediction?.predictedWaitMin ?? metrics.averageWaitMin}m
          </p>
          <p className="text-[11px] text-slate-500">
            SLA target &le; {activeVenue.slaWaitMinutes}m
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>IoT Occupancy</span>
            <Cpu className="h-4 w-4 text-navy-800" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-navy-900">
            {metrics.netPhysicalOccupancy} / {activeVenue.maxZoneCapacity}
          </p>
          <p className="text-[11px] text-slate-500">
            {metrics.peakDensityPct}% peak ultrasonic lane density
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Pending Recommendations</span>
            <Activity className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-1 font-mono text-2xl font-extrabold text-navy-900">
            {optimizationReport.recommendations.length}
          </p>
          <p className="text-[11px] text-slate-500">
            {optimizationReport.longWaitingTokens.length} SLA alert(s)
          </p>
        </div>
      </div>

      {/* Main Conversational Copilot Workspace */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Presets & Focus Controls */}
        <div className="space-y-4 xl:col-span-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
            <h3 className="text-sm font-bold text-navy-900">Analysis Focus Mode</h3>
            <p className="mt-1 text-xs text-slate-500">
              Steers Gemini prompt grounding toward a specific operational angle.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(['general', 'bottlenecks', 'staffing', 'iot'] as FocusMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFocus(mode)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold capitalize transition ${
                    focus === mode
                      ? 'border-navy-900 bg-navy-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {mode === 'iot' ? 'IoT Telemetry' : mode}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
            <h3 className="text-sm font-bold text-navy-900">One-Click Briefings</h3>
            <div className="mt-3 space-y-2.5">
              {PRESET_PROMPTS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setFocus(preset.focus);
                    void handleAsk(preset.question, preset.focus);
                  }}
                  className="w-full rounded-xl border border-slate-200/90 bg-slate-50/75 p-3 text-left transition hover:border-sky-300 hover:bg-sky-50/70 disabled:opacity-50"
                >
                  <p className="text-xs font-bold text-navy-900">{preset.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{preset.question}</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Chat Transcript & Composer */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-8">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-navy-900" />
              <h3 className="text-sm font-bold text-navy-900">Live Operations Thread</h3>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="text-xs font-semibold text-slate-500 hover:text-navy-900"
              >
                Clear Thread
              </button>
            )}
          </div>

          <div className="min-h-[340px] flex-1 space-y-3 overflow-y-auto pr-1">
            {messages.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="Ask SmartQ Copilot about live queue operations"
                description="Select a one-click briefing on the left or ask any natural-language question about active counters, congestion risk, ML predictions, or ESP32 occupancy."
              />
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-2xl p-4 text-xs ${
                    m.role === 'user'
                      ? 'ml-auto max-w-[82%] bg-navy-900 font-medium text-white'
                      : 'mr-auto max-w-[92%] border border-slate-200/80 bg-slate-50/80 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-line leading-relaxed">{m.content}</p>
                  {m.meta && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2 text-[10px] text-slate-500">
                      <span className="font-mono font-bold text-navy-900">
                        {m.meta.provider === 'gemini'
                          ? `Gemini (${m.meta.model})`
                          : 'SmartQ Deterministic Fallback'}
                      </span>
                      <span>•</span>
                      <span>
                        Snapshot: {m.meta.contextSnapshot.waitingCount} waiting,{' '}
                        {m.meta.contextSnapshot.predictedWaitMin}m ML est.,{' '}
                        {m.meta.contextSnapshot.netOccupancy} occupancy
                      </span>
                      {m.meta.fallbackReason && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                          {m.meta.fallbackReason}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk(question);
            }}
            className="mt-4 flex items-center gap-2.5 border-t border-slate-100 pt-4"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Ask about ${activeVenue.shortName} bottlenecks, staffing, or IoT telemetry...`}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white"
            />
            <button
              type="submit"
              disabled={loading || question.trim().length < 2}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin text-sky-300" />
              ) : (
                <Send className="h-4 w-4 text-sky-300" />
              )}
              Analyze
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
