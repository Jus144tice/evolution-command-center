// Client-safe formatting helpers.
export function fmtInt(n: number | null | undefined): string {
  if (n == null) return "–";
  return new Intl.NumberFormat().format(n);
}

export function fmtPct(n: number | null | undefined, digits = 1): string {
  if (n == null) return "–";
  return (n * 100).toFixed(digits) + "%";
}

export function fmtMb(n: number | null | undefined): string {
  if (n == null) return "n/a";
  if (n >= 1024) return (n / 1024).toFixed(2) + " GB";
  return n.toFixed(1) + " MB";
}

export function fmtNum(n: number | null | undefined, digits = 2): string {
  if (n == null) return "–";
  return n.toFixed(digits);
}

export function fmtDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "–";
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "–";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "–";
  const diff = (Date.now() - then) / 1000;
  if (diff < 5) return "just now";
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  return d.toLocaleString();
}

export function shortHash(h: string | null | undefined): string {
  if (!h) return "–";
  return h.slice(0, 12);
}
