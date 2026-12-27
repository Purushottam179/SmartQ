import React, { useMemo } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  Hash,
  Layers,
  Printer,
  Radio,
  User,
  XCircle,
} from 'lucide-react';
import { QueueToken, Venue } from '../../types';
import { formatFullTimestamp, formatMinutes } from '../../utils/formatters';
import { StatusBadge, getPriorityTone, getTokenStatusTone } from '../common/StatusBadge';

interface TokenReceiptCardProps {
  token: QueueToken;
  venue: Venue;
  showQr?: boolean;
  onNewToken?: () => void;
  onCancelToken?: (tokenId: string) => void;
  onTrackToken?: (tokenNumber: string) => void;
}

/** Deterministic SVG QR-like verification matrix derived from tokenNumber. */
function TokenQrSvg({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    const size = 9;
    const grid: boolean[] = [];
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }

    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const isCorner =
          (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
        if (isCorner) {
          const border =
            r === 0 ||
            r === 2 ||
            r === size - 1 ||
            r === size - 3 ||
            c === 0 ||
            c === 2 ||
            c === size - 1 ||
            c === size - 3;
          const center = (r === 1 && c === 1) || (r === 1 && c === size - 2) || (r === size - 2 && c === 1);
          grid.push(border || center);
        } else {
          hash ^= (r * 31 + c * 17) & 0xff;
          hash = Math.imul(hash, 16777619);
          grid.push(((hash >>> 0) & 1) === 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg viewBox="0 0 90 90" className="h-14 w-14 text-navy-950" aria-label={`QR code for ${seed}`}>
      {cells.map((filled, idx) =>
        filled ? (
          <rect
            key={idx}
            x={(idx % 9) * 10}
            y={Math.floor(idx / 9) * 10}
            width={9}
            height={9}
            rx={1.5}
            fill="currentColor"
          />
        ) : null
      )}
    </svg>
  );
}

export const TokenReceiptCard: React.FC<TokenReceiptCardProps> = ({
  token,
  venue,
  showQr = true,
  onNewToken,
  onCancelToken,
  onTrackToken,
}) => {
  const handlePrint = () => {
    window.print();
  };

  const handleDownloadText = () => {
    const lines = [
      '========================================',
      '       SMARTQ DIGITAL TOKEN RECEIPT     ',
      '========================================',
      `Venue          : ${venue.name}`,
      `Token ID       : ${token.tokenNumber}`,
      `Visitor Name   : ${token.visitorName}`,
      `Service        : ${token.serviceCategory}`,
      `Created At     : ${formatFullTimestamp(token.issuedAt)}`,
      `Queue Position : ${token.queuePosition > 0 ? `#${token.queuePosition}` : 'Not Waiting'}`,
      `Est. Wait Time : ${formatMinutes(token.predictedWaitMin)}`,
      `Current Status : ${token.status}`,
      token.counterCode ? `Assigned Desk  : ${token.counterCode}` : 'Assigned Desk  : Pending',
      '========================================',
      'Keep this digital receipt for counter call.',
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `SmartQ-Receipt-${token.tokenNumber}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="print-receipt-area overflow-hidden rounded-3xl border border-navy-700 bg-gradient-to-br from-navy-950 via-navy-900 to-navy-800 text-white shadow-xl animate-fade-in-up">
      {/* Receipt Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
            <Radio className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-extrabold tracking-wide text-white">SMARTQ DIGITAL RECEIPT</p>
            <p className="text-[11px] text-slate-300">{venue.shortName}</p>
          </div>
        </div>

        <StatusBadge
          label={token.status}
          tone={getTokenStatusTone(token.status)}
          pulse={token.status === 'Waiting' || token.status === 'Called' || token.status === 'Serving'}
        />
      </div>

      {/* Token Hero */}
      <div className="px-6 py-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-sky-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirmed Digital Token
            </span>
            <p className="mt-1 font-mono text-5xl font-extrabold tracking-tight text-white">
              {token.tokenNumber}
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-200">{token.visitorName}</p>
          </div>

          {showQr && (
            <div className="flex flex-col items-center rounded-2xl bg-white p-2.5 text-navy-950 shadow-lg">
              <TokenQrSvg seed={token.tokenNumber} />
              <span className="mt-1 font-mono text-[9px] font-bold tracking-wider">
                {token.tokenNumber}
              </span>
            </div>
          )}
        </div>

        {/* All Required Receipt Fields */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-xs">
          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Hash className="h-3 w-3" />
              Token ID
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold text-white">{token.tokenNumber}</p>
          </div>

          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <User className="h-3 w-3" />
              Visitor Name
            </p>
            <p className="mt-0.5 truncate font-semibold text-white">{token.visitorName}</p>
          </div>

          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Layers className="h-3 w-3" />
              Service Category
            </p>
            <p className="mt-0.5 font-semibold text-sky-200">{token.serviceCategory}</p>
          </div>

          <div>
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <Clock className="h-3 w-3" />
              Created Timestamp
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-200">
              {formatFullTimestamp(token.issuedAt)}
            </p>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Queue Position
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-sky-300 tabular-nums">
              {token.queuePosition > 0 ? `#${token.queuePosition}` : token.counterCode ? `At ${token.counterCode}` : '—'}
            </p>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Estimated Wait Time
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-emerald-300 tabular-nums">
              {token.status === 'Waiting' ? formatMinutes(token.predictedWaitMin) : 'Active / Closed'}
            </p>
          </div>

          <div className="col-span-2 flex items-center justify-between border-t border-white/10 pt-2.5">
            <span className="text-[11px] text-slate-300">Priority Tier</span>
            <StatusBadge
              label={token.priority.toUpperCase()}
              tone={getPriorityTone(token.priority)}
            />
          </div>
        </div>

        {/* Action Buttons (Hidden when printing) */}
        <div className="no-print mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-navy-950 shadow-sm transition hover:bg-sky-50"
          >
            <Printer className="h-4 w-4" />
            Print Digital Receipt
          </button>

          <button
            type="button"
            onClick={handleDownloadText}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/15"
            title="Download Receipt"
          >
            <Download className="h-4 w-4" />
            Save
          </button>

          {onTrackToken && (
            <button
              type="button"
              onClick={() => onTrackToken(token.tokenNumber)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/20 px-3.5 py-2.5 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/30 transition hover:bg-emerald-500/30"
            >
              <BellRing className="h-4 w-4" />
              Track Live
            </button>
          )}

          {onCancelToken && token.status === 'Waiting' && (
            <button
              type="button"
              onClick={() => onCancelToken(token.tokenNumber)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-2.5 text-xs font-semibold text-rose-200 ring-1 ring-rose-400/30 transition hover:bg-rose-500/30"
            >
              <XCircle className="h-4 w-4" />
              Cancel
            </button>
          )}

          {onNewToken && (
            <button
              type="button"
              onClick={onNewToken}
              className="rounded-xl bg-sky-500 px-3.5 py-2.5 text-xs font-bold text-navy-950 transition hover:bg-sky-400"
            >
              New Token
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
