import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Sparkles, TicketPlus } from 'lucide-react';
import { IssueTokenInput } from '../../context/SmartQContext';
import { CheckInSource, PriorityLevel, ServiceConfig } from '../../types';

interface TokenIssuerFormProps {
  services: ServiceConfig[];
  onSubmit: (input: IssueTokenInput) => Promise<void>;
}

export const TokenIssuerForm: React.FC<TokenIssuerFormProps> = ({ services, onSubmit }) => {
  const [visitorName, setVisitorName] = useState('');
  const [phoneMasked, setPhoneMasked] = useState('');
  const [serviceType, setServiceType] = useState(services[0]?.code ?? 'GEN');
  const [priority, setPriority] = useState<PriorityLevel>('standard');
  const [source, setSource] = useState<CheckInSource>('kiosk');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (services.length > 0 && !services.some((s) => s.code === serviceType)) {
      setServiceType(services[0].code);
    }
  }, [services, serviceType]);

  const handleSelectService = (svc: ServiceConfig) => {
    setServiceType(svc.code);
    if (svc.name === 'Priority Services' && priority === 'standard') {
      setPriority('priority');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitorName.trim()) {
      setErrorMsg('Please enter the visitor name before generating a token.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onSubmit({
        visitorName: visitorName.trim(),
        phoneMasked: phoneMasked.trim() || undefined,
        serviceType: serviceType || services[0]?.code || 'GEN',
        priority,
        source,
        notes: notes.trim() || undefined,
      });
      setVisitorName('');
      setPhoneMasked('');
      setNotes('');
      setPriority('standard');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to issue token.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="no-print rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-base font-bold text-navy-900">Generate Digital Queue Token</h3>
          <p className="text-xs text-slate-500">
            Auto-assigns unique token ID, queue position & estimated wait time in SQLite
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200">
          <Sparkles className="h-3.5 w-3.5" />
          Unique ID Guard
        </span>
      </div>

      {errorMsg && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          {errorMsg}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Visitor Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={visitorName}
            onChange={(e) => setVisitorName(e.target.value)}
            placeholder="e.g., Rohan Kulkarni"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Mobile / Reference (Optional)
          </label>
          <input
            type="text"
            value={phoneMasked}
            onChange={(e) => setPhoneMasked(e.target.value)}
            placeholder="e.g., +91 •••• 7420"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-700">Service Category</label>
          <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {services.map((svc) => {
              const selected = serviceType === svc.code;
              return (
                <button
                  key={svc.code}
                  type="button"
                  onClick={() => handleSelectService(svc)}
                  className={`flex items-center justify-between rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-navy-900 bg-navy-900 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold">{svc.name}</p>
                    <p
                      className={`mt-0.5 text-[11px] ${
                        selected ? 'text-sky-200' : 'text-slate-400'
                      }`}
                    >
                      Avg {svc.avgServiceMin}m • SLA {svc.slaTargetMin}m
                    </p>
                  </div>
                  <span
                    className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold ${
                      selected ? 'bg-white/15 text-sky-300' : 'bg-slate-100 text-navy-900'
                    }`}
                  >
                    {svc.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Priority Tier</label>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as PriorityLevel)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          >
            <option value="standard">Standard Queue</option>
            <option value="priority">Priority (Senior / Differently Abled / VIP)</option>
            <option value="emergency">Emergency / Urgent Fast-Track</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">Check-in Channel</label>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as CheckInSource)}
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-medium text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          >
            <option value="kiosk">Self-Service Kiosk</option>
            <option value="reception">Front Desk / Reception</option>
            <option value="mobile">Mobile QR Check-in</option>
            <option value="walk-in">Sensor Walk-in Tag</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-xs font-semibold text-slate-700">
            Operational Notes (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Passport renewal verification or senior citizen assistance"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy-900 outline-none transition focus:border-navy-800 focus:bg-white focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-navy-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-sky-300" />
            Generating Token...
          </>
        ) : (
          <>
            <TicketPlus className="h-4 w-4 text-sky-300" />
            Generate Digital Token & Receipt
          </>
        )}
      </button>
    </form>
  );
};
