// Document Register — one year at a time; filters live in the URL.
import { Download, Printer, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Badge, Card, ControlNo, Empty, PageHeader, Pagination, Row, SortTH, TD, TH, Table } from '../../components/ui';
import { useApi } from '../../lib/api';
import { DIRECTION, fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { DOC_STATUSES, TRANSACTION_TYPES, type Doc } from '../../lib/types';
import { BTN_S, INK, INPUT, MUTED, ROW, SURF } from '../../lib/ui';
import { DeadlineCell, DocFlags } from './docBits';

const FLAGS: Record<string, { label: string; test: (d: Doc) => boolean }> = {
  open: { label: 'Open (not released/closed)', test: d => d.is_open },
  overdue: { label: 'Overdue', test: d => d.overdue },
  due_soon: { label: 'Due soon', test: d => d.due_soon },
  ack_overdue: { label: 'Acknowledgement overdue', test: d => d.ack_overdue },
  arta: { label: 'ARTA-covered', test: d => !!d.transaction_type },
  referred: { label: 'Referred / endorsed', test: d => !!d.endorsement_no || d.referred },
  confidential: { label: 'Confidential', test: d => d.confidential }
};
type SortKey = 'control_no' | 'received_on' | 'subject' | 'deadline' | 'status';
const PAGE = 25;

export default function RegisterPage({ onOpen }: { onOpen: (id: string) => void }) {
  const { ref, is } = useSession();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(params.entries());
  const year = Number(f.year) || Number(ref?.today.slice(0, 4)) || new Date().getFullYear();
  const { data, loading, error } = useApi<{ rows: Doc[] }>(`/documents?year=${year}`);
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }); };
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'control_no', dir: -1 });
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [params]);

  const rows = useMemo(() => {
    const s = (f.q ?? '').trim().toLowerCase();
    const list = (data?.rows ?? []).filter(d =>
      (!f.flag || FLAGS[f.flag]?.test(d)) && (!f.dir || d.direction === f.dir) && (!f.status || d.status === f.status) &&
      (!f.tt || (f.tt === 'none' ? !d.transaction_type : d.transaction_type === f.tt)) && (!f.office || d.office_code === f.office) &&
      (f.status === 'Void' || f.void === '1' || d.status !== 'Void') &&
      (!s || [d.control_no, d.subject, d.sender, d.addressee, d.endorsement_no ?? '', d.doc_type, d.remarks].join(' ').toLowerCase().includes(s)));
    const val = (d: Doc) => ({ control_no: d.control_no, received_on: d.date_received, subject: d.subject, deadline: d.deadline ?? '9999', status: d.status })[sort.key];
    return [...list].sort((a, b) => val(a).localeCompare(val(b)) * sort.dir);
  }, [data, f.flag, f.dir, f.status, f.tt, f.office, f.void, f.q, sort]);

  const shown = rows.slice((page - 1) * PAGE, page * PAGE);
  const active = Object.keys(f).filter(k => k !== 'year' && f[k]).length;
  const years = Array.from({ length: 3 }, (_, i) => Number(ref?.today.slice(0, 4) ?? year) - i);
  const sel = (k: string, label: string, opts: [string, string][]) => (
    <select value={f[k] ?? ''} onChange={e => set(k, e.target.value)} className={`${INPUT} !py-1.5`} aria-label={label}>
      <option value="">{label}: all</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );

  return (
    <>
      <PageHeader title="Document Register" sub={<>{loading ? 'Loading…' : `${rows.length} of ${data?.rows.length ?? 0} records in ${year}`}{f.flag && FLAGS[f.flag] ? <> · <b>{FLAGS[f.flag].label}</b></> : null}</>}
        actions={<>
          {is('admin', 'hrmo', 'pacd') && <a className={BTN_S} href="/paper-register.html" target="_blank" rel="noopener" title="Blank paper register to print and keep at the desk for outages"><Printer className="w-4 h-4" />Paper register</a>}
          {is('admin', 'hrmo', 'viewer') && <a className={BTN_S} href={`/api/documents/export.csv?year=${year}`}><Download className="w-4 h-4" />Export {year} (CSV)</a>}
        </>} />

      <div className={`${SURF} rounded-lg p-3 mb-4 space-y-2`}>
        <div className="flex flex-col md:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={f.q ?? ''} onChange={e => set('q', e.target.value)} placeholder="Control no., subject, sender, endorsement no.…" className={`${INPUT} pl-9`} aria-label="Search register" />
          </div>
          <select value={year} onChange={e => set('year', e.target.value)} className={`${INPUT} md:!w-28`} aria-label="Year">{years.map(y => <option key={y}>{y}</option>)}</select>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          {sel('flag', 'Quick filter', Object.entries(FLAGS).map(([k, v]) => [k, v.label]))}
          {sel('dir', 'Direction', Object.entries(DIRECTION))}
          {sel('status', 'Status', [...DOC_STATUSES, 'Void'].map(s => [s, s]))}
          {sel('tt', 'Transaction', [['none', 'Not ARTA-covered'], ...TRANSACTION_TYPES.map(t => [t, t] as [string, string])])}
          {sel('office', 'Office', (ref?.sections ?? []).map(s => [s.code, `${s.code} — ${s.name}`]))}
        </div>
        {active > 0 && <button className={`text-xs inline-flex items-center gap-1 ${MUTED} hover:underline`} onClick={() => setParams(f.year ? { year: f.year } : {}, { replace: true })}><RotateCcw className="w-3 h-3" />Clear filters</button>}
      </div>

      <Card>
        {error ? <Empty>{error}</Empty> : !rows.length ? <Empty>{loading ? 'Loading…' : 'No records match.'}</Empty> : <>
          <div className="hidden md:block">
            <Table head={<>
              <SortTH k="control_no" label="Control No." sort={sort} setSort={setSort} />
              <SortTH k="received_on" label="Received" sort={sort} setSort={setSort} />
              <SortTH k="subject" label="Subject" sort={sort} setSort={setSort} />
              <TH className="hidden 2xl:table-cell">From / To</TH>
              <TH className="hidden lg:table-cell">ARTA</TH>
              <SortTH k="deadline" label="Deadline" sort={sort} setSort={setSort} />
              <SortTH k="status" label="Status" sort={sort} setSort={setSort} />
            </>}>
              {shown.map(d => (
                <Row key={d.id} id={d.id} tabIndex={0} onClick={() => onOpen(d.id)} onKeyDown={e => e.key === 'Enter' && onOpen(d.id)} className={`cursor-pointer ${ROW} focus:outline-none focus:bg-pebble/25 dark:focus:bg-slate-800`}>
                  <TD><ControlNo>{d.control_no}</ControlNo>{d.endorsement_no && <div className={`text-[11px] ${MUTED}`}>{d.endorsement_no}</div>}</TD>
                  <TD className={`text-xs whitespace-nowrap ${MUTED}`}>{fmtDate(d.received_on)}</TD>
                  <TD className="min-w-[240px] max-w-[420px]"><div className={`truncate ${INK}`}>{d.subject}</div><div className={`text-xs ${MUTED}`}>{d.doc_type}{d.office_code ? ` · ${d.office_code}` : ''}</div></TD>
                  <TD className={`hidden 2xl:table-cell text-xs max-w-[180px] truncate ${MUTED}`}>{d.direction === 'OUT' ? `To: ${d.addressee}` : d.sender}</TD>
                  <TD className="hidden lg:table-cell">{d.transaction_type ? <Badge tone="blue">{d.transaction_type}{d.classification ? ` · ${d.classification}` : ''}</Badge> : <span className={`text-xs ${MUTED}`}>—</span>}</TD>
                  <TD><DeadlineCell d={d} /></TD>
                  <TD><DocFlags d={d} /></TD>
                </Row>
              ))}
            </Table>
          </div>
          <ul className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map(d => (
              <li key={d.id}><button onClick={() => onOpen(d.id)} className={`w-full text-left px-4 py-3 ${ROW}`}>
                <div className="flex items-center justify-between gap-2"><ControlNo>{d.control_no}</ControlNo><span className={`text-xs ${MUTED}`}>{fmtDate(d.received_on)}</span></div>
                <div className={`text-sm mt-1 ${INK}`}>{d.subject}</div>
                <div className="mt-2 flex items-center justify-between gap-2"><DocFlags d={d} /><DeadlineCell d={d} /></div>
              </button></li>
            ))}
          </ul>
          <Pagination page={page} pages={Math.max(1, Math.ceil(rows.length / PAGE))} total={rows.length} setPage={setPage} />
        </>}
      </Card>
    </>
  );
}
