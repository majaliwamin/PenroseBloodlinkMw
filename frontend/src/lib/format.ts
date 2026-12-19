/** Small formatting helpers shared by the UI. All dates are stored as ISO UTC strings. */

export function toDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  const d = toDate(iso);
  if (!d) return '';
  const diff = Math.max(0, now - d.getTime()) / 1000;
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  if (diff < 172800) return 'Yesterday';
  return `${Math.floor(diff / 86400)} d ago`;
}

export function clockTime(iso: string | null | undefined): string {
  const d = toDate(iso);
  if (!d) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function dateTime(iso: string | null | undefined): string {
  const d = toDate(iso);
  if (!d) return '—';
  return `${d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' })} ${clockTime(iso)}`;
}

export function dateOnly(iso: string | null | undefined): string {
  const d = toDate(iso);
  if (!d) return '—';
  return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
}

export function headerDate(now: Date): string {
  return now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function headerTime(now: Date): string {
  return now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

const STATUS_LABELS: Record<string, string> = {
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  IN_TRANSIT: 'In transit',
  QUARANTINE: 'Quarantine',
  EXPIRED: 'Expired',
  DELIVERED: 'Delivered',
  TRANSFUSED: 'Transfused',
  DISCARDED: 'Discarded',
  REQUESTED: 'Requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  ASSIGNED: 'Assigned',
  CANCELLED: 'Cancelled',
  PLANNED: 'Planned',
  DISPATCHED: 'Dispatched',
  IN_FLIGHT: 'In Flight',
  COMPLETED: 'Completed',
  CHARGING: 'Charging',
  STANDBY: 'Standby',
  MAINTENANCE: 'Maintenance',
  NORMAL: 'Normal',
  EXCURSION: 'Excursion',
  SENSOR_FAULT: 'Sensor fault',
  NO_DATA: 'No data',
  ROUTINE: 'Routine',
  URGENT: 'Urgent',
  EMERGENCY: 'Emergency',
};

export function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export const PRODUCT_LABELS: Record<string, string> = {
  PRBC: 'Packed Red Cells (PRBC)',
  PLATELETS: 'Platelets',
  PLASMA: 'Plasma',
  WHOLE_BLOOD: 'Whole Blood',
};

export const PRODUCT_SHORT: Record<string, string> = {
  PRBC: 'PRBC',
  PLATELETS: 'Platelets',
  PLASMA: 'Plasma',
  WHOLE_BLOOD: 'Whole Blood',
};

export function pct(v: number | null | undefined): string {
  return `${Math.round(v ?? 0)}%`;
}

export function mm(n: number | null | undefined, digits = 1): string {
  return n === null || n === undefined || Number.isNaN(n) ? '—' : n.toFixed(digits);
}

export function toCsvSafe(s: string): string {
  return s.replace(/[<>]/g, '');
}
