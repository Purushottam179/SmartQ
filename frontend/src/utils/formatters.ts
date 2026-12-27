import { CongestionLevel, DomainType, PriorityLevel, TokenStatus } from '../types';

export function formatMinutes(mins: number): string {
  if (mins < 1) return '< 1 min';
  const rounded = Math.round(mins * 10) / 10;
  return `${rounded} min`;
}

export function formatClockTime(isoString: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatFullTimestamp(isoString: string | null): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatElapsedSince(isoString: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoString).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function getDomainLabel(domain: DomainType): string {
  const labels: Record<DomainType, string> = {
    hospital: 'Healthcare / OPD',
    bank: 'Retail Banking',
    railway: 'Railway Ticketing',
    government: 'Public Service Hub',
  };
  return labels[domain];
}

export function getPriorityLabel(priority: PriorityLevel): string {
  const map: Record<PriorityLevel, string> = {
    emergency: 'Urgent / Critical',
    priority: 'Priority / Senior',
    standard: 'Standard',
  };
  return map[priority];
}

export function getTokenStatusLabel(status: TokenStatus): string {
  return status;
}

export function getCongestionMeta(level: CongestionLevel): {
  label: string;
  summary: string;
} {
  if (level === 'Critical') {
    return {
      label: 'Critical',
      summary: 'Severe congestion; open backup counters and prioritize overdue visitors',
    };
  }
  if (level === 'High') {
    return {
      label: 'High',
      summary: 'Counter queue depth or wait SLA exceeded; extra capacity advised',
    };
  }
  if (level === 'Medium') {
    return {
      label: 'Medium',
      summary: 'Elevated arrival velocity; within manageable SLA bounds',
    };
  }
  return {
    label: 'Low',
    summary: 'Balanced counter utilization and low physical queue depth',
  };
}
