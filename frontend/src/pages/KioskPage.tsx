import React, { useMemo, useState } from 'react';
import { Receipt, Sparkles } from 'lucide-react';
import { VisitorSupportAssistant } from '../components/ai/VisitorSupportAssistant';
import { EmptyState } from '../components/common/StateFeedback';
import { StatusBadge, getTokenStatusTone } from '../components/common/StatusBadge';
import { TokenIssuerForm } from '../components/queue/TokenIssuerForm';
import { TokenReceiptCard } from '../components/queue/TokenReceiptCard';
import { IssueTokenInput, useSmartQ } from '../context/SmartQContext';

export const KioskPage: React.FC = () => {
  const { activeVenue, counters, tokens, settings, issueToken, cancelToken, openTokenTracker } =
    useSmartQ();
  const [selectedReceiptTokenId, setSelectedReceiptTokenId] = useState<string | null>(null);

  const activeReceiptToken = useMemo(() => {
    if (!selectedReceiptTokenId) return null;
    return (
      tokens.find(
        (t) => t.id === selectedReceiptTokenId || t.tokenNumber === selectedReceiptTokenId
      ) ?? null
    );
  }, [tokens, selectedReceiptTokenId]);

  const handleIssue = async (input: IssueTokenInput) => {
    const created = await issueToken(input);
    setSelectedReceiptTokenId(created.tokenNumber);
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Token Issuance Form */}
        <div className="xl:col-span-7">
          <TokenIssuerForm services={activeVenue.services} onSubmit={handleIssue} />
        </div>

        {/* Right: Printable Digital Token Receipt OR Live Service Wait Preview */}
        <div className="space-y-5 xl:col-span-5">
          {activeReceiptToken ? (
            <TokenReceiptCard
              token={activeReceiptToken}
              venue={activeVenue}
              showQr={settings.kioskQrEnabled}
              onNewToken={() => setSelectedReceiptTokenId(null)}
              onCancelToken={(tokenNum) => {
                void cancelToken(tokenNum);
              }}
              onTrackToken={(tokenNum) => openTokenTracker(tokenNum)}
            />
          ) : (
            <div className="no-print rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-700">
                <Sparkles className="h-4 w-4" />
                Live Service Queue Estimates
              </div>
              <h3 className="mt-2 text-base font-bold text-navy-900">
                {activeVenue.shortName} Categories
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Select a service category to automatically generate a unique Token ID, queue
                position, and printable digital receipt.
              </p>

              <div className="mt-4 space-y-3">
                {activeVenue.services.map((svc) => {
                  const waitingForSvc = tokens.filter(
                    (t) => t.status === 'Waiting' && t.serviceType === svc.code
                  ).length;
                  const openCounters = counters.filter(
                    (c) => c.status === 'online' && c.serviceTypes.includes(svc.code)
                  ).length;

                  return (
                    <div
                      key={svc.code}
                      className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/75 px-4 py-3"
                    >
                      <div>
                        <p className="text-xs font-bold text-navy-900">{svc.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {openCounters} active desk{openCounters === 1 ? '' : 's'} • {waitingForSvc}{' '}
                          waiting
                        </p>
                      </div>
                      <span className="rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-navy-900 ring-1 ring-slate-200">
                        ~
                        {Math.max(
                          2,
                          Math.round(
                            ((waitingForSvc + 1) * svc.avgServiceMin) / Math.max(1, openCounters)
                          )
                        )}
                        m
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Generated Tokens (Click any token to view/print receipt) */}
      <div className="no-print rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-navy-800" />
            <h3 className="text-sm font-bold text-navy-900">
              Recent Persisted Tokens (Click to Open Printable Receipt)
            </h3>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Showing latest {Math.min(8, tokens.length)}
          </span>
        </div>

        {tokens.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={Receipt}
              title="No tokens issued yet"
              description="Fill out the form above to generate the first digital token and printable receipt for this venue."
              compact
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {tokens.slice(0, 8).map((tok) => {
              const isActive = activeReceiptToken?.tokenNumber === tok.tokenNumber;
              return (
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => setSelectedReceiptTokenId(tok.tokenNumber)}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                    isActive
                      ? 'border-navy-900 bg-navy-900/5 ring-2 ring-navy-900/10'
                      : 'border-slate-200/80 bg-slate-50/70 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-sm font-extrabold text-navy-900">
                      {tok.tokenNumber}
                    </span>
                    <StatusBadge label={tok.status} tone={getTokenStatusTone(tok.status)} />
                  </div>
                  <p className="mt-1.5 truncate text-xs font-semibold text-slate-800">
                    {tok.visitorName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{tok.serviceCategory}</p>
                  <div className="mt-2 flex w-full items-center justify-between font-mono text-[11px] text-slate-500">
                    <span>{tok.queuePosition > 0 ? `Pos #${tok.queuePosition}` : 'Processed'}</span>
                    <span>~{tok.predictedWaitMin}m</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {settings.aiVisitorSupportEnabled && (
        <VisitorSupportAssistant
          venueId={activeVenue.id}
          venueName={activeVenue.shortName}
          tokenId={activeReceiptToken?.tokenNumber}
        />
      )}
    </div>
  );
};
