// QMS Monitoring > KPIs: Quality Objectives and KPI Monitoring (BDH-ADM-AO-12F01 Rev 0). One list per year (decision K2).
// The QMS Coordinator and Document Controller keep the list; each section head enters the results and explanation of
// their own KPIs (decision K1). Status, latest result and flags are calculated by the server (src/kpi.js).
import { Copy, Download, FilePlus2, Link2, Pencil, Printer, Save, Stamp, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Card, ControlNo, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW, pill } from '../../lib/ui';
import ActionForm from './ActionForm';
import { HistoryList, Info, isRecorder } from './qmsBits';
import { clip, Flags, fmtNum, KpiBadge, type Kpi, type KpiList } from './registerBits';

const Q = ['q1', 'q2', 'q3', 'q4'] as const;
const DEF = ['direction', 'kpi', 'definition', 'data_source', 'unit', 'section_code', 'owner_position', 'better', 'target', 'frequency', 'remarks'] as const;
const APPROVAL = ['kpi', 'definition', 'better', 'target', 'frequency'];
type F = Record<(typeof DEF)[number], string> & { active: boolean };
const targetText = (k: Kpi) => k.target == null ? '—' : `${k.better === 'Lower' ? '≤' : '≥'} ${fmtNum(k.target)}${k.unit === '%' ? '%' : ''}`;

/* ---------- add / edit a KPI (Coordinator, Document Controller) ---------- */
function KpiForm({ edit, list, onClose, onSaved }: { edit?: Kpi; list: KpiList; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const init = (): F => ({ ...Object.fromEntries(DEF.map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : ''])) as unknown as F,
    active: edit ? edit.active : true, ...(edit ? {} : { better: 'Higher', frequency: 'Quarterly' }) });
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [why, setWhy] = useState({ change_reason: '', change_approved_on: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sections = (ref?.sections ?? []).filter(s => s.active);
  const approved = !!edit && !!list.approved_on;
  const needsApproval = approved && APPROVAL.some(k => f[k as keyof F] !== start[k as keyof F]);

  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.kpi.trim()) e.kpi = 'Enter the quality objective or KPI.';
    if (f.target !== '' && !Number.isFinite(Number(f.target))) e.target = 'The target must be a number (e.g., 90 for 90%).';
    if (needsApproval && (!why.change_reason.trim() || !why.change_approved_on)) e.change = 'The list is approved: give the reason and the date the COH approved the change.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of DEF) if (f[k] !== start[k]) body[k] = f[k] === '' ? null : k === 'target' ? Number(f[k]) : f[k];
    if (f.active !== start.active) body.active = f.active;
    if (needsApproval) Object.assign(body, why);
    try {
      if (edit) { if (Object.keys(body).length) await api('PATCH', `/qms/registers/kpis/${edit.id}`, body); toast('Saved'); onSaved(edit.id); }
      else { const r = await api<{ id: string; seq: number }>('POST', '/qms/registers/kpis', { ...body, year: list.year }); toast(`KPI No. ${r.seq} added`); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  const sel = (k: keyof F, values: string[], blank?: string) => <select className={inputCls()} value={f[k] as string} onChange={set(k)}>
    {blank != null && <option value="">{blank}</option>}{values.map(v => <option key={v}>{v}</option>)}</select>;

  return (
    <Modal size="lg" title={edit ? `Edit KPI No. ${edit.seq} (${edit.year})` : `New KPI for ${list.year}`} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Strategic direction" className="sm:col-span-2">{sel('direction', list.lists.direction, '—')}</Field>
        <Field label="Quality objective/ KPI" required className="sm:col-span-2"><input className={inputCls()} value={f.kpi} onChange={set('kpi')} /></Field>
        <Field label="Definition and formula" className="sm:col-span-2"><textarea rows={2} className={inputCls()} value={f.definition} onChange={set('definition')} /></Field>
        <Field label="Data source"><input className={inputCls()} value={f.data_source} onChange={set('data_source')} /></Field>
        <Field label="Unit" hint="e.g., %, minutes, number"><input className={inputCls()} value={f.unit} onChange={set('unit')} /></Field>
        <Field label="Indicator owner's section" hint="Its head enters the results">
          <select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">— None (Coordinator enters) —</option>
            {sections.map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="Indicator owner (position)"><input className={inputCls()} value={f.owner_position} onChange={set('owner_position')} /></Field>
        <Field label="Better when">{sel('better', list.lists.better)}</Field>
        <Field label="Target" hint="A number in the KPI's unit"><input inputMode="decimal" className={inputCls()} value={f.target} onChange={set('target')} /></Field>
        <Field label="Frequency" hint="Monthly KPIs report one figure per quarter">{sel('frequency', list.lists.frequency)}</Field>
        <Field label="Remarks"><input className={inputCls()} value={f.remarks} onChange={set('remarks')} /></Field>
        {edit && <label className={`sm:col-span-2 text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />
          Active (untick to stop monitoring this KPI; it stays on record)</label>}
        {needsApproval && <div className="sm:col-span-2 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 grid sm:grid-cols-2 gap-3">
          <p className="sm:col-span-2 text-xs text-amber-900 dark:text-amber-200">The {list.year} list was approved on {fmtDate(list.approved_on)}. Changes to a KPI, its formula or target need COH approval (AO-12 Section 5).</p>
          <Field label="Reason for the change" required><input className={inputCls()} value={why.change_reason} onChange={e => setWhy({ ...why, change_reason: e.target.value })} /></Field>
          <Field label="Date the COH approved the change" required><input type="date" max={ref?.today} className={inputCls()} value={why.change_approved_on} onChange={e => setWhy({ ...why, change_approved_on: e.target.value })} /></Field>
        </div>}
      </div>
    </Modal>
  );
}

/* ---------- one KPI: details, results entry, SIR, history ---------- */
function KpiDrawer({ id, list, onClose, openAction }: { id: string; list: KpiList; onClose: () => void; openAction: (id: string) => void }) {
  const { me, toast } = useSession();
  const { data: k, error, reload } = useApi<Kpi>(`/qms/registers/kpis/${id}`);
  const [edit, setEdit] = useState(false);
  const [openSir, setOpenSir] = useState(false);
  const [w, setW] = useState<Record<string, string>>({});
  const [cause, setCause] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (k) { setW({ ...Object.fromEntries(Q.map(q => [q, k[q] == null ? '' : String(k[q])])), explanation: k.explanation }); setCause(k.system_cause); } }, [k]);
  if (error) return <Drawer label="KPI" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!k) return <Drawer label="KPI" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const canEnter = !!k.editable?.includes('q1');
  const changed = Q.some(q => w[q] !== (k[q] == null ? '' : String(k[q]))) || w.explanation !== k.explanation || cause !== k.system_cause;
  const save = async () => {
    setErr('');
    const body: Record<string, unknown> = {};
    for (const q of Q) if (w[q] !== (k[q] == null ? '' : String(k[q]))) {
      if (w[q] !== '' && !Number.isFinite(Number(w[q]))) { setErr(`${q.toUpperCase()} must be a number.`); return; }
      body[q] = w[q] === '' ? null : Number(w[q]);
    }
    if (w.explanation !== k.explanation) body.explanation = w.explanation;
    if (cause !== k.system_cause) body.system_cause = cause;
    try { await api('PATCH', `/qms/registers/kpis/${k.id}`, body); toast('Results saved'); reload(); notifyChanged(); } catch (e) { setErr((e as Error).message); }
  };
  const link = async (actionId: string) => {
    try { await api('POST', `/qms/registers/kpis/${k.id}/link-sir`, { action_id: actionId }); toast('SIR linked'); reload(); notifyChanged(); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <Drawer label={`KPI ${k.seq}`} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><ControlNo>{k.year} · No. {k.seq}</ControlNo><KpiBadge s={k.calc.status} />
              {!k.active && <Badge tone="gray">Inactive</Badge>}{k.section_code && <span className={`text-xs ${MUTED}`}>{k.section_code}</span>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{k.kpi}</h2>
            <div className="mt-2"><Flags flags={k.calc.flags} /></div>
          </div>
          {list.canManage && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="space-y-3">
          <Info label="Definition and formula">{k.definition}</Info>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Info label="Strategic direction">{k.direction}</Info><Info label="Data source">{k.data_source}</Info><Info label="Unit">{k.unit}</Info>
            <Info label="Indicator owner">{[k.owner_position, k.section_name].filter(Boolean).join(' · ')}</Info>
            <Info label="Target">{targetText(k)}</Info><Info label="Frequency">{k.frequency}</Info>
          </div>
          {k.remarks && <Info label="Remarks">{k.remarks}</Info>}
        </section>

        <section className="space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Results {k.year}</h3>
          <div className="grid grid-cols-4 gap-2">
            {Q.map((q, i) => <Field key={q} label={`Q${i + 1}`}>{canEnter
              ? <input inputMode="decimal" className={inputCls()} value={w[q] ?? ''} onChange={e => setW({ ...w, [q]: e.target.value })} />
              : <div className={`text-sm ${INK}`}>{fmtNum(k[q]) || '—'}</div>}</Field>)}
          </div>
          <div className={`text-xs ${MUTED}`}>Latest result <b className={INK}>{fmtNum(k.calc.latest) || '—'}</b> · quarters below target <b className={INK}>{k.calc.quartersBelow ?? '—'}</b>
            {k.calc.reviewReasons.length > 0 && <> · <span className="text-rose-700 dark:text-rose-400">{k.calc.reviewReasons.join('; ')}</span></>}</div>
          {canEnter ? <>
            <Field label="Explanation and action (required when below target)"><textarea rows={3} className={inputCls()} value={w.explanation ?? ''} onChange={e => setW({ ...w, explanation: e.target.value })} /></Field>
            <label className={`text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={cause} onChange={e => setCause(e.target.checked)} />
              The cause is in the system: an SIR is needed (AO-12 Step 5)</label>
            {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
            <div><button className={BTN_P} disabled={!changed} onClick={save}><Save className="w-4 h-4" />Save results</button>
              <span className={`ml-3 text-xs ${MUTED}`}>Enter by the 10th working day after each quarter (AO-12 Step 2).</span></div>
          </> : <Info label="Explanation and action">{k.explanation}</Info>}
        </section>

        <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>SIR</h3>
          {k.sir_action_id ? <button className={`${BTN_S} !py-1`} onClick={() => openAction(k.sir_action_id!)}><Link2 className="w-4 h-4" />{k.sir_ref}</button>
            : k.calc.flags.includes('SIR needed') && list.canLinkSir && isRecorder(me)
              ? <><p className={`text-xs ${MUTED}`}>Below target with a system cause: raise an SIR (AO-09).</p><button className={BTN_S} onClick={() => setOpenSir(true)}><FilePlus2 className="w-4 h-4" />Open SIR</button></>
              : <p className={`text-sm ${MUTED}`}>{k.calc.flags.includes('SIR needed') ? 'None linked yet. The QMS Coordinator opens the SIR.' : 'None linked.'}</p>}
        </section>
        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={k.history} /></section>
      </div>
      {edit && <KpiForm edit={k} list={list} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {openSir && <ActionForm preset={{ kind: 'SIR', source: 'KPI below target', source_ref: `AO-12F01 ${k.year} No. ${k.seq}`, title: `KPI below target: ${clip(k.kpi, 80)}`,
        section_code: k.section_code ?? '', detected_on: '' }} onClose={() => setOpenSir(false)} onSaved={newId => link(newId)} />}
    </Drawer>
  );
}

/* ---------- dashboard ---------- */
function Dashboard({ d, show }: { d: KpiList; show: (f: string) => void }) {
  const s = d.dashboard.summary;
  const Stat = ({ label, value, tone, f }: { label: string; value: number; tone?: 'rose' | 'amber'; f: string }) => (
    <button onClick={() => show(f)} className={`text-left rounded-lg border px-3 py-2.5 hover:border-moss ${tone && value ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);
  const Group = ({ title, col, rows }: { title: string; col: string; rows: KpiList['dashboard']['byDirection'] }) => (
    <Card title={title}>{!rows.length ? <Empty>No KPIs yet.</Empty> : (
      <Table head={<><TH>{col}</TH><TH className="text-right">KPIs</TH><TH className="text-right">Met</TH><TH className="text-right">Below</TH><TH className="text-right">No data</TH></>}>
        {rows.map(r => <tr key={r.key} className={ROW}><TD className="text-sm">{r.key}</TD><TD className="text-right tabular-nums">{r.total}</TD><TD className="text-right tabular-nums">{r.met}</TD>
          <TD className="text-right tabular-nums text-rose-700 dark:text-rose-400">{r.below || ''}</TD><TD className={`text-right tabular-nums ${MUTED}`}>{r.noData || ''}</TD></tr>)}
      </Table>)}</Card>);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
        <Stat label="Active KPIs" value={s.total} f="" /><Stat label="Met" value={s.met} f="Met" /><Stat label="Below target" value={s.below} tone="rose" f="Below target" />
        <Stat label="No data yet" value={s.noData} f="No data" /><Stat label="Review needed (AO-12)" value={s.reviewNeeded} tone="rose" f="Review needed" />
        <Stat label="Results not entered" value={s.missing} tone="amber" f="Result not entered" /><Stat label="Explanation needed" value={s.explanationNeeded} tone="amber" f="Explanation needed" />
      </div>
      <div className="grid lg:grid-cols-2 gap-4"><Group title="By strategic direction" col="Strategic direction" rows={d.dashboard.byDirection} />
        <Group title="By section (indicator owner)" col="Section" rows={d.dashboard.bySection} /></div>
    </div>
  );
}

/* ---------- the tab ---------- */
export default function KpiTab({ openAction }: { openAction: (id: string) => void }) {
  const { me, ref, toast } = useSession();
  const thisYear = Number((ref?.today ?? new Date().toISOString()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const { data: d, error, reload } = useApi<KpiList>(`/qms/registers/kpis?year=${year}`);
  const [view, setView] = useState<'list' | 'dashboard'>('list');
  const [q, setQ] = useState('');
  const [flag, setFlag] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [approve, setApprove] = useState(false);
  const [appr, setAppr] = useState({ approved_on: '', note: '' });
  const [err, setErr] = useState('');
  const rows = useMemo(() => (d?.rows ?? []).filter(k => {
    if (!flag && !k.active) return false;
    if (flag && ['Met', 'Below target', 'No data'].includes(flag) ? k.calc.status !== flag || !k.active : flag && !k.calc.flags.some(x => x.startsWith(flag))) return false;
    if (q) { const s = q.toLowerCase(); if (![k.kpi, k.definition, k.owner_position, k.section_code ?? ''].some(x => x.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, flag]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const years = [...new Set([thisYear + 1, thisYear, ...d.years.map(y => y.year)])].sort((a, b) => b - a);
  const prev = d.years.find(y => y.year === year - 1 && y.n > 0);
  const copy = async () => {
    try { const r = await api<{ copied: number }>('POST', '/qms/registers/kpis/copy', { from: year - 1, to: year }); toast(`${r.copied} KPIs copied from ${year - 1}`); reload(); notifyChanged(); }
    catch (e) { toast((e as Error).message); }
  };
  const recordApproval = async () => {
    setErr('');
    try { await api('POST', `/qms/registers/kpis/years/${year}/approve`, { approved_on: appr.approved_on, note: appr.note || undefined }); toast('COH approval recorded'); setApprove(false); reload(); }
    catch (e) { setErr((e as Error).message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Year" className={`${INPUT} !w-auto !py-1.5`} value={year} onChange={e => { setYear(Number(e.target.value)); setOpenId(null); }}>
          {years.map(y => <option key={y}>{y}</option>)}</select>
        {(['list', 'dashboard'] as const).map(v => <button key={v} className={pill(view === v)} onClick={() => setView(v)}>{v === 'list' ? 'KPI list' : 'Dashboard'}</button>)}
        <span className={`text-sm ${MUTED}`}>{d.approved_on ? <>List approved by the COH on <b className={INK}>{fmtDate(d.approved_on)}</b></> : d.rows.length ? 'List not yet approved by the COH' : ''}</span>
        <span className="flex-1" />
        {d.canManage && d.rows.length > 0 && <button className={BTN_S} onClick={() => { setAppr({ approved_on: d.approved_on ?? ref?.today ?? '', note: '' }); setApprove(true); }}><Stamp className="w-4 h-4" />Record COH approval</button>}
        {me?.role !== 'owner' && <><Link className={BTN_S} to={`/qms/registers/kpis/print?year=${year}`}><Printer className="w-4 h-4" />Print F01</Link>
          <a className={BTN_S} href={`/api/qms/registers/kpis.csv?year=${year}`}><Download className="w-4 h-4" />CSV</a></>}
        {d.canManage && <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />New KPI</button>}
      </div>
      {me?.role === 'owner' && <p className={`text-sm ${MUTED}`}>KPIs of your section ({me.section_code}). Enter each quarter's result by the 10th working day after the quarter, and explain any result below target.</p>}
      {d.canManage && !d.rows.length && prev && <div className="rounded-md border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center gap-3">
        <p className={`text-sm ${INK} flex-1`}>No KPIs for {year} yet. Start from the {year - 1} list: definitions and targets are copied, results are not (AO-12 Step 1).</p>
        <button className={BTN_P} onClick={copy}><Copy className="w-4 h-4" />Copy {prev.n} KPIs from {year - 1}</button></div>}

      {view === 'dashboard' ? <Dashboard d={d} show={f => { setFlag(f); setView('list'); }} /> : <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input aria-label="Search" placeholder="Search KPI, owner" className={`${INPUT} !w-56 !py-1.5`} value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Show" className={`${INPUT} !w-auto !py-1.5`} value={flag} onChange={e => setFlag(e.target.value)}>
            <option value="">Active KPIs</option>{['Met', 'Below target', 'No data', 'Review needed', 'Result not entered', 'Explanation needed', 'SIR needed'].map(x => <option key={x}>{x}</option>)}</select>
          {(q || flag) && <button className={`text-xs ${MUTED} underline`} onClick={() => { setQ(''); setFlag(''); }}>Clear</button>}
          <span className={`text-xs ${MUTED} ml-auto`}>{rows.length} of {d.rows.length}</span>
        </div>
        {!rows.length ? <Empty>{d.rows.length ? 'No KPIs match.' : `No KPIs for ${year} yet.`}</Empty> : (
          <Table head={<><TH>No.</TH><TH>Quality objective/ KPI</TH><TH>Owner</TH><TH>Target</TH><TH className="text-right">Q1</TH><TH className="text-right">Q2</TH><TH className="text-right">Q3</TH><TH className="text-right">Q4</TH><TH>Status</TH><TH>Flags</TH></>}>
            {rows.map(k => (
              <tr key={k.id} className={`${ROW} cursor-pointer ${k.active ? '' : 'opacity-50'}`} onClick={() => setOpenId(k.id)}>
                <TD className="tabular-nums">{k.seq}</TD>
                <TD className="max-w-[360px]"><div className={`text-sm ${INK}`}>{k.kpi}</div>{k.direction && <div className={`text-[11px] ${MUTED}`}>{k.direction}</div>}</TD>
                <TD className="text-xs max-w-[160px]">{k.owner_position || '—'}{k.section_code && <div className={MUTED}>{k.section_code}</div>}</TD>
                <TD className="text-sm whitespace-nowrap">{targetText(k)}</TD>
                {Q.map(qq => <TD key={qq} className={`text-right tabular-nums text-sm ${k[qq] != null && k.target != null && (k.better === 'Lower' ? k[qq]! > k.target : k[qq]! < k.target) ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}`}>{fmtNum(k[qq])}</TD>)}
                <TD><KpiBadge s={k.calc.status} /></TD>
                <TD className="max-w-[240px]"><Flags flags={k.calc.flags} /></TD>
              </tr>))}
          </Table>)}
      </Card>}
      {openId && <KpiDrawer key={openId} id={openId} list={d} onClose={() => setOpenId(null)} openAction={openAction} />}
      {adding && <KpiForm list={d} onClose={() => setAdding(false)} onSaved={id => { reload(); setOpenId(id); }} />}
      {approve && <Modal title={`COH approval of the ${year} KPI list`} onClose={() => setApprove(false)}
        footer={<><button className={BTN_S} onClick={() => setApprove(false)}>Cancel</button><button className={BTN_P} onClick={recordApproval}><Stamp className="w-4 h-4" />Record</button></>}>
        <p className={`text-sm ${MUTED}`}>AO-12 Step 1: the COH approves the list on paper or by e-signature. Record the date here. After this, a change to a KPI, its formula or target needs the COH's approval again.</p>
        <Field label="Date approved by the COH" required><input type="date" max={ref?.today} className={inputCls()} value={appr.approved_on} onChange={e => setAppr({ ...appr, approved_on: e.target.value })} /></Field>
        {d.approved_on && <Field label="Reason for changing the approval date" required><input className={inputCls()} value={appr.note} onChange={e => setAppr({ ...appr, note: e.target.value })} /></Field>}
        {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
      </Modal>}
    </div>
  );
}
