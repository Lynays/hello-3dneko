export function fmtMs(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return '-';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s (${Math.round(ms)} ms)` : `${ms} ms`;
}

export function badgeCls(status: string | undefined): string {
  if (status === 'passed') return 'badge-ok';
  if (status === 'blocked') return 'badge-err';
  if (status === 'pending') return 'badge-warn';
  return '';
}

export function ticketBadgeCls(status: string | undefined): string {
  if (status === 'resolved') return 'badge-ok';
  if (status === 'in_progress') return 'badge-warn';
  return '';
}
