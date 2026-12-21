// QMS Monitoring > Risks and Opportunities: the register (F03 Rev 1), its dashboard (the Excel Dashboard sheet), approved versions.
import { Download, FilePlus2, Printer, Stamp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ControlNo, Empty, Field, Modal, TD, TH, Table, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, BTN_XS, INK, INPUT, MUTED, ROW, pill } from '../../lib/ui';
import { clip, Flags, OCC, RatingBadge, SEV, type Roa, type RoaList, type RoaVersion } from './registerBits';
import RoaDrawer from './RoaDrawer';
import RoaForm from './RoaForm';

type View = 'register' | 'dashboard' | 'versions';
interface Filter { q: string; validation: string; source: string; unit: string; rating: string; flag: string; occ: string; sev: string; riskType: string; showDropped: boolean; }
const NO_FILTER: Filter = { q: '', validation: '', source: '', unit: '', rating: '', flag: '', occ: '', sev: '', riskType: '', showDropped: false };

function matches(x: Roa, f: Filter) {
  if (!f.showDropped && x.validation === 'Dropped' && f.validation !== 'Dropped') return false;
  if (f.validation && x.validation !== f.validation) return false;
  if (f.source && x.source !== f.source) return false;
  if (f.unit && x.unit !== f.unit) return false;
  if (f.riskType && x.risk_type !== f.riskType) return false;
  if (f.rating === 'Not rated' ? !!x.calc.rating || !x.risk_desc : f.rating && x.calc.rating !== f.rating) return false;
  if (f.flag === 'Any flag' ? !x.calc.flags.length : f.flag && !x.calc.flags.includes(f.flag)) return false;
  if (f.occ && String(x.occ) !== f.occ) return false;
  if (f.sev && String(x.sev) !== f.sev) return false;
  if (f.q) { const q = f.q.toLowerCase(); if (![x.ref_no, x.issue, x.risk_desc, x.opp_desc, x.risk_owner].some(s => s?.toLowerCase().includes(q))) return false; }
  return true;
}

function Stat({ label, value, tone, onClick }: { label: string; value: number; tone?: 'rose' | 'amber'; onClick?: () => void }) {
  const t = tone && value > 0 ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900';
  return (
    <button onClick={onClick} className={`text-left rounded-lg border px-3 py-2.5 ${t} hover:border-moss`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div>
    </button>);
}

function Dashboard({ d, show }: { d: RoaList; show: (f: Partial<Filter>) => void }) {
  const s = d.dashboard.summary, db = d.dashboard;
  const max = Math.max(1, ...db.heat.flatMap(h => h.cells));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
        <Stat label="Entries (not dropped)" value={s.entries} onClick={() => show({})} />
        <Stat label="For validation" value={s.forValidation} onClick={() => show({ validation: 'For validation' })} />
        <Stat label="Validated or revised" value={s.validatedOrRevised} onClick={() => show({})} />
        <Stat label="Not yet rated" value={s.notRated} tone="amber" onClick={() => show({ rating: 'Not rated' })} />
        <Stat label="High risks (initial)" value={s.high} tone="rose" onClick={() => show({ rating: 'High' })} />
        <Stat label="High/ Sev 5 not reported to COH" value={s.highNotReported} tone="rose" onClick={() => show({ flag: 'Report to COH' })} />
        <Stat label="Moderate/ High without RTAP" value={s.modHighNoRtap} tone="amber" onClick={() => show({ flag: 'RTAP needed' })} />
        <Stat label="Overdue risk actions" value={s.overdueRiskActions} tone="rose" onClick={() => show({ flag: 'RTAP overdue' })} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <Card title="Risk rating: initial and residual">
          <Table head={<><TH>Rating</TH><TH className="text-right">Initial</TH><TH className="text-right">Residual</TH></>}>
            {(['High', 'Moderate', 'Low'] as const).map(r => <tr key={r} className={`${ROW} cursor-pointer`} onClick={() => show({ rating: r })}>
              <TD><RatingBadge r={r} /></TD><TD className="text-right tabular-nums">{db.initial[r]}</TD><TD className="text-right tabular-nums">{db.residual[r]}</TD></tr>)}
          </Table>
        </Card>
        <Card title="Opportunities">
          <Table head={<><TH>Rating</TH><TH className="text-right">Count</TH><TH className="text-right">Pursue</TH></>}>
            {db.opportunities.map(o => <tr key={o.key}><TD><RatingBadge r={o.key} /></TD><TD className="text-right tabular-nums">{o.count}</TD><TD className="text-right tabular-nums">{o.pursue}</TD></tr>)}
          </Table>
          <div className={`px-4 py-2 text-xs ${MUTED} space-y-0.5`}>
            <div>Pursue without action plan: <b>{s.pursueNoPlan}</b> · Open opportunity actions: <b>{s.openOppActions}</b> · Overdue: <b>{s.overdueOppActions}</b></div>
            <div>Results achieved: <b>{s.oppAchieved}</b> · Not achieved: <b>{s.oppNotAchieved}</b></div>
          </div>
        </Card>
        <Card title="Flags (automatic)">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">{db.flags.map(f => (
            <li key={f.key}><button className={`w-full flex justify-between px-4 py-1.5 text-sm ${ROW}`} onClick={() => show({ flag: f.key })}>
              <span className={INK}>{f.key}</span><span className={`tabular-nums ${f.count ? 'font-semibold text-rose-700 dark:text-rose-400' : MUTED}`}>{f.count}</span></button></li>))}</ul>
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Card title="Top 10 risks (residual score; initial if residual not yet rated)">
          {!db.top10.length ? <Empty>No rated risks yet.</Empty> : (
            <Table head={<><TH>Risk</TH><TH className="text-right">Score</TH><TH>Rating</TH></>}>
              {db.top10.map(t => <tr key={t.id} className={`${ROW} cursor-pointer`} onClick={() => show({ q: t.ref_no })}>
                <TD><ControlNo>{t.ref_no}</ControlNo> <span className="text-sm">{clip(t.risk_desc, 90)}</span></TD><TD className="text-right tabular-nums">{t.score}</TD><TD><RatingBadge r={t.rating} /></TD></tr>)}
            </Table>)}
        </Card>
        <Card title="Heat map: number of risks by occurrence × severity (initial rating)">
          <div className="p-4 overflow-x-auto">
            <table className="text-xs border-separate border-spacing-1 mx-auto">
              <thead><tr><th className={`text-left font-normal ${MUTED}`}>Occurrence \ Severity</th>{SEV.map(s => <th key={s} className={`font-normal ${MUTED} w-16`}>{s}</th>)}</tr></thead>
              <tbody>{db.heat.map(h => <tr key={h.occ}><th className={`text-left font-normal ${MUTED} pr-2 whitespace-nowrap`}>{OCC[h.occ - 1]}</th>
                {h.cells.map((n, i) => <td key={i}><button onClick={() => n && show({ occ: String(h.occ), sev: String(i + 1) })} disabled={!n}
                  className={`w-16 h-10 rounded text-sm font-semibold ${n ? 'bg-rose-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'}`}
                  style={n ? { opacity: 0.45 + 0.55 * (n / max) } : undefined} aria-label={`${OCC[h.occ - 1]}, ${SEV[i]}: ${n}`}>{n || ''}</button></td>)}</tr>)}</tbody>
            </table>
          </div>
        </Card>
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        {([['By source', 'Source', db.bySource, 'source'], ['By risk type', 'Risk type', db.byRiskType, 'riskType']] as const).map(([t, col, rows, key]) => (
          <Card key={t} title={t}>
            <Table head={<><TH>{col}</TH><TH className="text-right">Total</TH><TH className="text-right">High</TH><TH className="text-right">Moderate</TH><TH className="text-right">Low</TH><TH className="text-right">Unrated</TH></>}>
              {rows.map(r => <tr key={r.key} className={`${ROW} ${r.total ? 'cursor-pointer' : ''}`} onClick={() => r.total && show({ [key]: r.key })}>
                <TD className="text-sm">{r.key}</TD><TD className="text-right tabular-nums">{r.total}</TD><TD className="text-right tabular-nums text-rose-700 dark:text-rose-400">{r.High || ''}</TD>
                <TD className="text-right tabular-nums">{r.Moderate || ''}</TD><TD className="text-right tabular-nums">{r.Low || ''}</TD><TD className={`text-right tabular-nums ${MUTED}`}>{r.unrated || ''}</TD></tr>)}
            </Table>
          </Card>))}
      </div>
    </div>
  );
}

function Versions({ d }: { d: RoaList }) {
  const { ref, toast } = useSession();
  const { data, reload } = useApi<RoaVersion[]>('/qms/registers/roa/versions');
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ as_of: ref?.today ?? '', approved_on: ref?.today ?? '', note: '' });
  const [err, setErr] = useState('');
  const record = async () => {
    setErr('');
    try { const r = await api<{ version: number }>('POST', '/qms/registers/roa/versions', v); toast(`Approved version ${r.version} recorded`); setOpen(false); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };
  return (
    <Card title="Approved versions of the register" action={d.canApprove && <button className={BTN_S} onClick={() => setOpen(true)}><Stamp className="w-4 h-4" />Record approved version</button>}>
      <p className={`px-4 pt-3 text-xs ${MUTED}`}>AO-03 Step 12: the Management Committee reviews the register and the COH approves it on paper or by e-signature. The Document Controller then records the approved version here. A recorded version is a fixed copy: it cannot be changed. A later approval becomes version 2, 3 …</p>
      {!data?.length ? <Empty>No approved version recorded yet.</Empty> : (
        <Table head={<><TH>Version</TH><TH>As of</TH><TH>Approved by the COH on</TH><TH>Entries</TH><TH>Recorded</TH><TH>Reason</TH><TH /></>}>
          {data.map(x => <tr key={x.id} className={ROW}><TD className="font-semibold">{x.version}</TD><TD>{fmtDate(x.as_of)}</TD><TD>{fmtDate(x.approved_on)}</TD><TD>{x.entries}</TD>
            <TD className="text-xs">{fmtTs(x.recorded_at)}<br />{x.recorded_by_name}</TD><TD className="text-xs">{x.note || '—'}</TD>
            <TD><Link className={BTN_XS} to={`/qms/registers/roa/print?version=${x.id}`}><Printer className="w-3.5 h-3.5" />Open</Link></TD></tr>)}
        </Table>)}
      {open && <Modal title="Record approved version" onClose={() => setOpen(false)}
        footer={<><button className={BTN_S} onClick={() => setOpen(false)}>Cancel</button><button className={BTN_P} onClick={record}><Stamp className="w-4 h-4" />Record</button></>}>
        <p className={`text-sm ${MUTED}`}>Saves a fixed copy of all {d.rows.length} entries as they are now, with their calculated ratings.</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Register as of" required><input type="date" max={ref?.today} className={inputCls()} value={v.as_of} onChange={e => setV({ ...v, as_of: e.target.value })} /></Field>
          <Field label="Date approved by the COH" required><input type="date" max={ref?.today} className={inputCls()} value={v.approved_on} onChange={e => setV({ ...v, approved_on: e.target.value })} /></Field>
          <Field label={data?.length ? 'Reason for a new version' : 'Note'} required={!!data?.length} className="sm:col-span-2"><input className={inputCls()} value={v.note} onChange={e => setV({ ...v, note: e.target.value })} /></Field>
        </div>
        {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
      </Modal>}
    </Card>
  );
}

export default function RoaTab({ openAction }: { openAction: (id: string) => void }) {
  const { me } = useSession();
  const { data: d, error } = useApi<RoaList>('/qms/registers/roa');
  const [view, setView] = useState<View>('register');
  const [f, setF] = useState<Filter>(NO_FILTER);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(x => matches(x, f)), [d, f]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const set = (k: keyof Filter) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const show = (x: Partial<Filter>) => { setF({ ...NO_FILTER, ...x }); setView('register'); };
  const filtered = JSON.stringify(f) !== JSON.stringify(NO_FILTER);
  const flagNames = d.dashboard.flags.map(x => x.key);
  const seeAll = me?.role !== 'owner';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(['register', 'dashboard', ...(seeAll ? ['versions'] : [])] as View[]).map(v => <button key={v} className={pill(view === v)} onClick={() => setView(v)}>
          {v === 'register' ? 'Register' : v === 'dashboard' ? 'Dashboard' : 'Approved versions'}</button>)}
        <span className="flex-1" />
        {seeAll && <><Link className={BTN_S} to="/qms/registers/roa/print"><Printer className="w-4 h-4" />Print</Link>
          <a className={BTN_S} href="/api/qms/registers/roa.csv"><Download className="w-4 h-4" />CSV</a></>}
        {d.canCreate && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />New entry</button>}
      </div>
      {me?.role === 'owner' && <p className={`text-sm ${MUTED}`}>Entries of your section ({me.section_code}). Update the status of your actions each quarter; other changes go through the Document Controller.</p>}

      {view === 'dashboard' && <Dashboard d={d} show={show} />}
      {view === 'versions' && <Versions d={d} />}
      {view === 'register' && <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search ref, issue, risk, owner" className={`${INPUT} !w-56 !py-1.5`} value={f.q} onChange={set('q')} />
          <select aria-label="Validation" className={`${INPUT} !w-auto !py-1.5`} value={f.validation} onChange={set('validation')}><option value="">All statuses</option>{d.lists.validation.map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Source" className={`${INPUT} !w-auto !py-1.5`} value={f.source} onChange={set('source')}><option value="">All sources</option>{d.lists.source.map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Unit" className={`${INPUT} !w-auto !py-1.5`} value={f.unit} onChange={set('unit')}><option value="">All units</option>{d.units.map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Rating" className={`${INPUT} !w-auto !py-1.5`} value={f.rating} onChange={set('rating')}><option value="">All ratings</option>{['High', 'Moderate', 'Low', 'Not rated'].map(v => <option key={v}>{v}</option>)}</select>
          <select aria-label="Flag" className={`${INPUT} !w-auto !py-1.5`} value={f.flag} onChange={set('flag')}><option value="">All entries</option><option>Any flag</option>{flagNames.map(v => <option key={v}>{v}</option>)}</select>
          <label className={`text-xs ${MUTED} inline-flex items-center gap-1`}><input type="checkbox" checked={f.showDropped} onChange={e => setF({ ...f, showDropped: e.target.checked })} />Show dropped</label>
          {filtered && <button className={`text-xs ${MUTED} underline`} onClick={() => setF(NO_FILTER)}>Clear filters</button>}
          <span className={`text-xs ${MUTED} ml-auto`}>{rows.length} of {d.rows.length}</span>
        </div>
        {!rows.length ? <Empty>No entries match.</Empty> : (
          <Table head={<><TH>Ref. No.</TH><TH>Issue and risk</TH><TH>Risk</TH><TH>Opportunity</TH><TH>Action</TH><TH>Flags</TH></>}>
            {rows.map(x => (
              <tr key={x.id} className={`${ROW} cursor-pointer ${x.validation === 'Dropped' ? 'opacity-50' : ''}`} onClick={() => setOpenId(x.id)}>
                <TD><ControlNo>{x.ref_no}</ControlNo><div className={`text-[11px] ${MUTED}`}>{x.unit}</div>
                  {x.validation !== 'Validated' && <Badge tone={x.validation === 'For validation' ? 'blue' : 'gray'}>{x.validation}</Badge>}</TD>
                <TD className="max-w-[420px]"><div className={`text-sm ${INK}`}>{clip(x.issue || x.opp_desc, 90)}</div>{x.risk_desc && <div className={`text-xs ${MUTED}`}>{clip(x.risk_desc)}</div>}</TD>
                <TD className="whitespace-nowrap">{x.risk_desc ? <><RatingBadge r={x.calc.rating} />{x.calc.residualRating && <span className={`text-xs ${MUTED}`}> → <RatingBadge r={x.calc.residualRating} title="Residual" /></span>}
                  {x.calc.rs != null && <div className={`text-[11px] ${MUTED}`}>RS {x.calc.rs}{x.calc.residualRs != null ? ` → ${x.calc.residualRs}` : ''}</div>}</> : <span className={`text-xs ${MUTED}`}>—</span>}</TD>
                <TD className="whitespace-nowrap">{x.opp_desc ? <><RatingBadge r={x.calc.oppRating} />{x.opp_decision && <div className={`text-[11px] ${MUTED}`}>{x.opp_decision}</div>}</> : <span className={`text-xs ${MUTED}`}>—</span>}</TD>
                <TD className="text-xs whitespace-nowrap">{x.rtap_status ?? '—'}{x.rtap_target && <div className={MUTED}>Target {fmtDate(x.rtap_target)}</div>}</TD>
                <TD className="max-w-[260px]"><Flags flags={x.calc.flags} /></TD>
              </tr>))}
          </Table>)}
      </Card>}
      {openId && <RoaDrawer key={openId} id={openId} meta={d} onClose={() => setOpenId(null)} openAction={openAction} />}
      {adding && <RoaForm meta={d} onClose={() => setAdding(false)} onSaved={id => setOpenId(id)} />}
    </div>
  );
}
