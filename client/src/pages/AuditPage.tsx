// Audit trail (read-only) with an integrity check of the hash chain.
import { Lock, Search, ShieldCheck, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Card, Empty, PageHeader, Pagination, TD, TH, Table } from '../components/ui';
import { api, useApi } from '../lib/api';
import { fmtTs } from '../lib/format';
import { useSession } from '../lib/session';
import type { AuditRow } from '../lib/types';
import { BTN_P, INK, INPUT, MUTED, SURF } from '../lib/ui';

const show = (o: Record<string, unknown> | null) => o ? Object.entries(o).map(([k, v]) => `${k}: ${v === null || v === '' ? '—' : String(v)}`).join('; ') : '';

export default function AuditPage() {
  const { toast } = useSession();
  const [q, setQ] = useState(''); const [entity, setEntity] = useState(''); const [action, setAction] = useState(''); const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ q, entity, action, page: String(page) }).toString();
  const { data, error } = useApi<{ total: number; page: number; pages: number; rows: AuditRow[]; actions: string[] }>(`/audit?${qs}`);
  const [check, setCheck] = useState<{ ok: boolean; checked: number; brokenAt: number | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const verify = async () => {
    setChecking(true);
    try { setCheck(await api('GET', '/audit/verify')); } catch (e) { toast((e as Error).message, 'error'); } finally { setChecking(false); }
  };
  useEffect(() => { verify(); }, []); // check once on opening the page

  return (
    <>
      <PageHeader title="Audit trail" sub={<span className="inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" />Every change is recorded automatically. Entries cannot be edited or deleted.</span>}
        actions={<button className={BTN_P} onClick={verify} disabled={checking}><ShieldCheck className="w-4 h-4" />{checking ? 'Checking…' : 'Check integrity'}</button>} />
      {check && (
        <div role="status" className={`mb-4 rounded-lg border px-4 py-3 flex items-center gap-3 ${check.ok
          ? 'border-moss/60 bg-moss/15 dark:bg-moss/10' : 'border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30'}`}>
          <span className={`grid place-items-center w-9 h-9 rounded-full shrink-0 ${check.ok ? 'bg-brand text-white dark:bg-moss dark:text-night' : 'bg-rose-700 text-white'}`}>
            {check.ok ? <ShieldCheck className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}</span>
          <div className="text-sm">
            <div className={`font-semibold ${check.ok ? 'text-brand dark:text-pebble' : 'text-rose-800 dark:text-rose-300'}`}>{check.ok ? 'Intact — all entries verified' : `Integrity problem at entry #${check.brokenAt}`}</div>
            <div className={check.ok ? MUTED : 'text-rose-800 dark:text-rose-300'}>{check.ok ? `${check.checked} entries checked against the hash chain just now.` : 'Report this to the system owner and ICTU.'}</div>
          </div>
        </div>
      )}
      <div className={`${SURF} rounded-lg p-3 mb-4 grid sm:grid-cols-3 gap-2`}>
        <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="Record, user, detail…" className={`${INPUT} pl-9 !py-1.5`} aria-label="Search audit" /></div>
        <select value={entity} onChange={e => { setEntity(e.target.value); setPage(1); }} className={`${INPUT} !py-1.5`} aria-label="Area">
          <option value="">Area: all</option>{['document', 'project', 'user', 'setting', 'auth'].map(x => <option key={x}>{x}</option>)}</select>
        <select value={action} onChange={e => { setAction(e.target.value); setPage(1); }} className={`${INPUT} !py-1.5`} aria-label="Action">
          <option value="">Action: all</option>{data?.actions.map(a => <option key={a}>{a}</option>)}</select>
      </div>
      <Card>
        {error ? <Empty>{error}</Empty> : !data?.rows.length ? <Empty>No entries.</Empty> : <>
          <Table head={<><TH>When</TH><TH>User</TH><TH>Action</TH><TH>Record</TH><TH className="hidden lg:table-cell">Change</TH><TH className="hidden xl:table-cell">IP</TH></>}>
            {data.rows.map(a => (
              <tr key={a.id}>
                <TD className={`text-xs whitespace-nowrap ${MUTED}`}>{fmtTs(a.ts)}</TD>
                <TD><div className={`text-xs font-medium ${INK}`}>{a.username}</div><div className={`text-[11px] ${MUTED}`}>{a.role}</div></TD>
                <TD><Badge tone="brand" className="font-mono !text-[10px]">{a.action}</Badge></TD>
                <TD className={`text-xs ${INK} min-w-[160px]`}>{a.target}{a.details && <div className={MUTED}>{a.details}</div>}</TD>
                <TD className={`hidden lg:table-cell text-xs ${MUTED} max-w-[380px]`}>{a.prev ? <><span className="line-through opacity-70">{show(a.prev)}</span><br /></> : null}{show(a.next)}</TD>
                <TD className={`hidden xl:table-cell text-xs font-mono ${MUTED}`}>{a.ip}</TD>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} pages={data.pages} total={data.total} setPage={setPage} />
        </>}
      </Card>
    </>
  );
}
