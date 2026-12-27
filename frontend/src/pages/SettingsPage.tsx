import React, { useEffect, useState } from 'react';
import { Bot, BrainCircuit, Building2, Cpu, Loader2, Save, Sliders, Sparkles, Volume2 } from 'lucide-react';
import { useSmartQ } from '../context/SmartQContext';
import { aiService } from '../services/aiService';
import { AdminSettingsState, AIStatusData } from '../types';

export const SettingsPage: React.FC = () => {
  const { activeVenue, settings, updateSettings, updateVenueConfig } = useSmartQ();
  const [draft, setDraft] = useState<AdminSettingsState>(settings);
  const [slaWaitMinutes, setSlaWaitMinutes] = useState<number>(activeVenue.slaWaitMinutes);
  const [maxZoneCapacity, setMaxZoneCapacity] = useState<number>(activeVenue.maxZoneCapacity);
  const [saving, setSaving] = useState<boolean>(false);
  const [aiStatus, setAiStatus] = useState<AIStatusData | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    setSlaWaitMinutes(activeVenue.slaWaitMinutes);
    setMaxZoneCapacity(activeVenue.maxZoneCapacity);
  }, [activeVenue.id, activeVenue.slaWaitMinutes, activeVenue.maxZoneCapacity]);

  useEffect(() => {
    void aiService
      .getStatus()
      .then((res) => setAiStatus(res))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateVenueConfig({ slaWaitMinutes, maxZoneCapacity });
      await updateSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 animate-fade-in-up">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div>
          <h2 className="text-base font-bold text-navy-900">
            System & Operational Configuration
          </h2>
          <p className="text-xs text-slate-500">
            Active venue profile: <strong>{activeVenue.name}</strong> (SLA:{' '}
            {slaWaitMinutes} min, Capacity: {maxZoneCapacity})
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-navy-800 disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin text-sky-300" />
          ) : (
            <Save className="h-4 w-4 text-sky-300" />
          )}
          {saving ? 'Saving to DB...' : 'Save Configuration'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Active Venue Capacity & SLA */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Building2 className="h-4 w-4 text-navy-800" />
            <h3 className="text-sm font-bold text-navy-900">
              Venue SLA & Physical Capacity ({activeVenue.shortName})
            </h3>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Target Wait-Time SLA (minutes)
              </label>
              <input
                type="number"
                min={3}
                max={60}
                value={slaWaitMinutes}
                onChange={(e) => setSlaWaitMinutes(Math.max(3, Number(e.target.value)))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Controls the SLA threshold line in dashboard wait-time charts
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Waiting Zone Max Capacity (persons)
              </label>
              <input
                type="number"
                min={10}
                max={500}
                value={maxZoneCapacity}
                onChange={(e) => setMaxZoneCapacity(Math.max(10, Number(e.target.value)))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Calibrates the IR physical occupancy percentage meter
              </p>
            </div>
          </div>
        </div>

        {/* Queue & Routing Intelligence */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <BrainCircuit className="h-4 w-4 text-sky-600" />
            <h3 className="text-sm font-bold text-navy-900">Queue & ML Routing Engine</h3>
          </div>

          <div className="mt-4 space-y-4">
            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-800">ML Wait-Time Forecasting</p>
                <p className="text-[11px] text-slate-500">
                  Use Scikit-learn model + physical IoT features for wait estimates
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.mlWaitPredictionEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, mlWaitPredictionEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  Service-Compatible Dispatch Suggestions
                </p>
                <p className="text-[11px] text-slate-500">
                  Compute balanced counter suggestions requiring explicit admin confirmation
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.autoRoutingEnabled}
                onChange={(e) => setDraft({ ...draft, autoRoutingEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-800">Standby Counter Recommendations</p>
                <p className="text-[11px] text-slate-500">
                  Trigger one-click counter activation alerts during physical surges
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.autoScaleSuggestionEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, autoScaleSuggestionEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span>Priority Weight Multiplier</span>
                <span className="font-mono text-navy-900">
                  {draft.priorityWeightingMultiplier}x
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={0.5}
                value={draft.priorityWeightingMultiplier}
                onChange={(e) =>
                  setDraft({ ...draft, priorityWeightingMultiplier: Number(e.target.value) })
                }
                className="mt-2 w-full accent-navy-900"
              />
            </div>
          </div>
        </div>

        {/* Congestion & SLA Thresholds */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Sliders className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-bold text-navy-900">SLA & Congestion Thresholds</h3>
          </div>

          <div className="mt-4 space-y-5">
            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span>Ultrasonic Surge Alert Threshold</span>
                <span className="font-mono font-bold text-rose-600">
                  {draft.surgeThresholdPct}%
                </span>
              </div>
              <input
                type="range"
                min={50}
                max={95}
                step={5}
                value={draft.surgeThresholdPct}
                onChange={(e) =>
                  setDraft({ ...draft, surgeThresholdPct: Number(e.target.value) })
                }
                className="mt-2 w-full accent-navy-900"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Triggers High Congestion status when lane density reaches this threshold
              </p>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span>SLA Warning Ratio</span>
                <span className="font-mono font-bold text-navy-900">
                  {draft.slaWarningRatioPct}%
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={100}
                step={5}
                value={draft.slaWarningRatioPct}
                onChange={(e) =>
                  setDraft({ ...draft, slaWarningRatioPct: Number(e.target.value) })
                }
                className="mt-2 w-full accent-navy-900"
              />
            </div>
          </div>
        </div>

        {/* MQTT & Edge Parameters */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Cpu className="h-4 w-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-navy-900">IoT & MQTT Broker Settings</h3>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">MQTT Broker URL</label>
              <input
                type="text"
                value={draft.mqttBrokerUrl}
                onChange={(e) => setDraft({ ...draft, mqttBrokerUrl: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Topic Namespace</label>
              <input
                type="text"
                value={draft.mqttTopicPrefix}
                onChange={(e) => setDraft({ ...draft, mqttTopicPrefix: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                UI Refresh Interval (sec)
              </label>
              <input
                type="number"
                min={2}
                max={30}
                value={draft.pollingIntervalSec}
                onChange={(e) =>
                  setDraft({ ...draft, pollingIntervalSec: Math.max(2, Number(e.target.value)) })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs text-navy-900 outline-none focus:border-navy-800 focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Kiosk & Display Preferences */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Volume2 className="h-4 w-4 text-navy-800" />
            <h3 className="text-sm font-bold text-navy-900">Kiosk & Lobby Display</h3>
          </div>

          <div className="mt-4 space-y-4">
            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-800">Kiosk Mobile QR Tracking</p>
                <p className="text-[11px] text-slate-500">
                  Render QR tracking pass on issued tickets
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.kioskQrEnabled}
                onChange={(e) => setDraft({ ...draft, kioskQrEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-800">Automated Chime & Voice Call</p>
                <p className="text-[11px] text-slate-500">
                  Enable lobby display audio alert when counters call next token
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.audioAnnouncementsEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, audioAnnouncementsEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-800">Browser Push Alerts</p>
                <p className="text-[11px] text-slate-500">
                  Dispatch native browser notifications for approaching turn &amp; counter calls
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.browserNotificationsEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, browserNotificationsEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Optional Future Extensions (Disabled Until Gateway Configured)
              </p>
              <div className="mt-2.5 space-y-2.5">
                <label className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      SMS Gateway Hook (Twilio / MSG91)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Optional future outbound SMS webhook integration
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.smsExtensionEnabled}
                    onChange={(e) =>
                      setDraft({ ...draft, smsExtensionEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
                  />
                </label>

                <label className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-slate-800">
                      WhatsApp Business API Hook
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Optional future template notifications via WhatsApp Cloud API
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draft.whatsappExtensionEnabled}
                    onChange={(e) =>
                      setDraft({ ...draft, whatsappExtensionEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* AI & Gemini LLM Integration Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-sky-600" />
              <h3 className="text-sm font-bold text-navy-900">
                Gemini AI &amp; Visitor Concierge Integration
              </h3>
            </div>
            {aiStatus && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  aiStatus.configured
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                }`}
              >
                {aiStatus.configured
                  ? `Connected: ${aiStatus.model}`
                  : 'Deterministic Fallback (Set GEMINI_API_KEY in .env)'}
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  AI Operations Insights Panel
                </p>
                <p className="text-[11px] text-slate-500">
                  Show live Gemini bottleneck &amp; staffing insights on Operations Overview
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.aiInsightsEnabled}
                onChange={(e) => setDraft({ ...draft, aiInsightsEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
              <div className="flex items-start gap-2">
                <Bot className="mt-0.5 h-4 w-4 shrink-0 text-navy-800" />
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Public Visitor Support AI Widget
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Enable AI concierge on Kiosk &amp; Token Tracker pages
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.aiVisitorSupportEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, aiVisitorSupportEnabled: e.target.checked })
                }
                className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-sky-500"
              />
            </label>
          </div>
          {aiStatus && (
            <p className="mt-3 text-[11px] text-slate-500">{aiStatus.note}</p>
          )}
        </div>
      </div>
    </form>
  );
};
