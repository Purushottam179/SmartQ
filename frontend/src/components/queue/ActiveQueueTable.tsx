import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  PhoneCall,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { PriorityLevel, QueueToken, TokenStatus } from '../../types';
import {
  formatClockTime,
  formatMinutes,
  getPriorityLabel,
  getTokenStatusLabel,
} from '../../utils/formatters';
import { EmptyState } from '../common/StateFeedback';
import { StatusBadge, getPriorityTone, getTokenStatusTone } from '../common/StatusBadge';

interface ActiveQueueTableProps {
  tokens: QueueToken[];
  compact?: boolean;
  selectedTokenId?: string | null;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onSelectToken?: (token: QueueToken) => void;
  onSkipToken?: (tokenId: string) => void;
  onRecallToken?: (tokenId: string) => void;
  onUpgradePriority?: (tokenId: string, priority: PriorityLevel) => void;
  onChangeStatus?: (tokenId: string, status: TokenStatus) => void;
}

export const ActiveQueueTable: React.FC<ActiveQueueTableProps> = ({
  tokens,
  compact = false,
  selectedTokenId,
  emptyActionLabel,
  onEmptyAction,
  onSelectToken,
  onSkipToken,
  onRecallToken,
  onUpgradePriority,
  onChangeStatus,
}) => {
  if (tokens.length === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="Queue is clear"
        description="No matching tokens are currently in this view."
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
        compact={compact}
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-card">
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-3">Pos</th>
              <th className="px-4 py-3">Token ID</th>
              <th className="px-4 py-3">Visitor</th>
              <th className="px-4 py-3">Service Category</th>
              <th className="px-4 py-3">Priority</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Counter</th>
              <th className="px-4 py-3">Est. Wait</th>
              {!compact && <th className="px-4 py-3">Created</th>}
              {(onSkipToken || onRecallToken || onUpgradePriority || onChangeStatus) && (
                <th className="px-4 py-3 text-right">Actions</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {tokens.map((token) => {
              const isSelected = selectedTokenId === token.id;
              return (
                <tr
                  key={token.id}
                  onClick={() => onSelectToken?.(token)}
                  className={`transition-colors ${onSelectToken ? 'cursor-pointer' : ''} ${
                    isSelected ? 'bg-sky-50/80' : 'hover:bg-slate-50/75'
                  }`}
                >
                  <td className="px-4 py-3 font-mono text-xs font-bold text-sky-700 tabular-nums">
                    {token.queuePosition > 0 ? `#${token.queuePosition}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs font-bold text-navy-900">
                      {token.tokenNumber}
                    </span>
                    {token.recallCount > 0 && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                        ×{token.recallCount}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{token.visitorName}</div>
                    {!compact && (
                      <div className="text-[11px] text-slate-400">
                        {token.phoneMasked} • {token.source}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-semibold text-slate-700">
                      {token.serviceCategory}
                    </span>
                    <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-600">
                      {token.serviceType}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={getPriorityLabel(token.priority)}
                      tone={getPriorityTone(token.priority)}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      label={getTokenStatusLabel(token.status)}
                      tone={getTokenStatusTone(token.status)}
                      pulse={token.status === 'Serving' || token.status === 'Called'}
                    />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    {token.counterCode ?? <span className="text-slate-400">Pending</span>}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-navy-900 tabular-nums">
                    {token.status === 'Completed' && token.actualWaitMin !== null
                      ? `${token.actualWaitMin} min`
                      : formatMinutes(token.predictedWaitMin)}
                  </td>
                  {!compact && (
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {formatClockTime(token.issuedAt)}
                    </td>
                  )}
                  {(onSkipToken || onRecallToken || onUpgradePriority || onChangeStatus) && (
                    <td
                      className="px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {onChangeStatus && token.status === 'Waiting' && (
                          <button
                            type="button"
                            onClick={() => onChangeStatus(token.tokenNumber, 'Called')}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100"
                            title="Call Token"
                          >
                            <PhoneCall className="h-3 w-3" />
                            Call
                          </button>
                        )}
                        {onRecallToken &&
                          (token.status === 'Called' || token.status === 'Serving') && (
                            <button
                              type="button"
                              onClick={() => onRecallToken(token.tokenNumber)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100"
                              title="Recall Token"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Recall
                            </button>
                          )}
                        {onChangeStatus &&
                          (token.status === 'Called' || token.status === 'Serving') && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeStatus(
                                  token.tokenNumber,
                                  token.status === 'Called' ? 'Serving' : 'Completed'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {token.status === 'Called' ? 'Serve' : 'Complete'}
                            </button>
                          )}
                        {onUpgradePriority &&
                          token.status === 'Waiting' &&
                          token.priority === 'standard' && (
                            <button
                              type="button"
                              onClick={() => onUpgradePriority(token.tokenNumber, 'priority')}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-100"
                              title="Elevate to Priority"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                              Prioritize
                            </button>
                          )}
                        {onSkipToken &&
                          (token.status === 'Waiting' ||
                            token.status === 'Called' ||
                            token.status === 'Serving') && (
                            <button
                              type="button"
                              onClick={() => onSkipToken(token.tokenNumber)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                              title="Skip Token"
                            >
                              <SkipForward className="h-3 w-3" />
                              Skip
                            </button>
                          )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
