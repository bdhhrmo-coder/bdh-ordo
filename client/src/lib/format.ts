// Display helpers. Dates arrive as 'YYYY-MM-DD' (local Manila dates) or ISO timestamps.
export const fmtDate = (s: string | null | undefined) => {
  if (!s) return '—';
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
};
export const fmtTs = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
export const ago = (s: string) => {
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
};
export const initials = (name: string) => name.replace(/^(Dr\.|Engr\.)\s*/, '').split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
export const load = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* preference only */ } };
export const DIRECTION = { IN: 'Incoming', OUT: 'Outgoing', INT: 'Internal' } as const;
