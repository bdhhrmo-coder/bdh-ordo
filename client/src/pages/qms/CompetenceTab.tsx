// QMS Monitoring > Competence: Competence Matrix (BDH-ADM-AO-15F01 Rev 0, to be recoded AO-05F01), procedure Competence and
// Awareness. Personal data (RA 10173): HRMU keeps the matrix and pastes the monthly staff list from the Kaagapay export;
// a section head sees and assesses only their own staff; everyone else sees counts by section (decisions C1, C2).
// License status, refresher due, competence gap and flags are calculated by the server (src/competence.js), as in F01.
import { ClipboardPaste, Download, FilePlus2, Pencil, Save, UserCheck, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Badge, Card, Drawer, Empty, Field, Modal, TD, TH, Table, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate, fmtTs } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, INPUT, MUTED, ROW } from '../../lib/ui';
import { Info } from './qmsBits';
import { Flags, GAP_TONE, LIC_STATUS_TONE, type CompetenceList, type CompRequirement, type Person } from './registerBits';

const LicBadge = ({ p }: { p: Person }) => <span className="whitespace-nowrap"><Badge tone={LIC_STATUS_TONE[p.calc.license] ?? 'gray'}>{p.calc.license}</Badge>
  {p.license_expiry && <span className={`ml-1 text-[11px] ${MUTED}`}>{fmtDate(p.license_expiry)}</span>}</span>;
const GapBadge = ({ g }: { g: string }) => g ? <Badge tone={GAP_TONE[g] ?? 'gray'}>{g === 'Yes' ? 'Gap open' : g === 'No' ? 'No gap' : 'Gap closed'}</Badge> : null;
const YNSel = ({ v, on, label }: { v: string; on: (v: string) => void; label: string }) => (
  <Field label={label}><select className={inputCls()} value={v} onChange={e => on(e.target.value)}><option value="">— Not yet checked —</option><option value="Y">Y · Yes</option><option value="N">N · No</option></select></Field>);
const LABEL: Record<string, string> = { employee_no: 'Employee No.', name: 'Name', position: 'Position', section_code: 'Unit', license_expiry: 'License expiry', oriented_on: 'Orientation date',
  refresher_on: 'Last refresher', meets_education: 'Meets education', meets_training: 'Meets training', meets_experience: 'Meets experience', critical_current: 'Critical competencies current',
  gap_description: 'Gap', action: 'Action', target_date: 'Target date', effectiveness: 'Effectiveness', checked_on: 'Date checked', checked_by: 'Checked by', active: 'Active' };

/* ---------- section head (or HRMU): assess a person ---------- */
const ASSESS = ['meets_education', 'meets_training', 'meets_experience', 'critical_current', 'gap_description', 'action', 'target_date', 'effectiveness', 'checked_on'] as const;
const INFO = ['employee_no', 'name', 'position', 'section_code', 'license_expiry', 'oriented_on', 'refresher_on'] as const;
type Form = Record<(typeof ASSESS)[number] | (typeof INFO)[number], string> & { active: boolean };
function PersonForm({ p, mode, onClose, onSaved }: { p?: Person; mode: 'add' | 'info' | 'assess'; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const init = (): Form => ({ ...Object.fromEntries([...ASSESS, ...INFO].map(k => [k, String((p as unknown as Record<string, unknown> | undefined)?.[k] ?? '')])) as unknown as Form, active: p?.active ?? true });
  const [f, setF] = useState<Form>(init);
  const [start] = useState<Form>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const keys: readonly string[] = mode === 'assess' ? ASSESS : mode === 'info' ? INFO : [...INFO, ...ASSESS];
  const save = async () => {
    const e: Record<string, string> = {};
    if (mode !== 'assess') for (const k of ['employee_no', 'name', 'position', 'section_code'] as const) if (!f[k].trim()) e[k] = `Enter the ${LABEL[k].toLowerCase()}.`;
    if (mode !== 'info' && f.effectiveness && !f.checked_on) e.checked_on = 'Give the date the effectiveness was checked.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of keys) { const v = f[k as keyof Form] as string; if (v !== start[k as keyof Form] || mode === 'add') body[k] = v === '' ? null : v; }
    if (mode === 'info' && f.active !== start.active) body.active = f.active;
    try {
      if (p) { await api('PATCH', `/qms/registers/competence/personnel/${p.id}`, body); toast('Saved'); onSaved(p.id); }
      else { const r = await api<{ id: string }>('POST', '/qms/registers/competence/personnel', body); toast('Added'); onSaved(r.id); }
      notifyChanged(); onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };
  return (
    <Modal size="lg" title={mode === 'add' ? 'Add a person' : mode === 'info' ? `Edit ${p?.name}` : `Assess ${p?.name}`} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      {mode !== 'assess' && <div className="grid sm:grid-cols-3 gap-3 mb-4">
        <Field label="Employee No." required><input className={inputCls()} value={f.employee_no} onChange={set('employee_no')} /></Field>
        <Field label="Name" required className="sm:col-span-2"><input className={inputCls()} value={f.name} onChange={set('name')} /></Field>
        <Field label="Position" required><input className={inputCls()} value={f.position} onChange={set('position')} /></Field>
        <Field label="Unit (section)" required><select className={inputCls()} value={f.section_code} onChange={set('section_code')}><option value="">—</option>
          {(ref?.sections ?? []).filter(s => s.active && s.code !== 'EXT').map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="License expiry" hint="Blank if no license is required"><input type="date" className={inputCls()} value={f.license_expiry} onChange={set('license_expiry')} /></Field>
        <Field label="Orientation date"><input type="date" max={ref?.today} className={inputCls()} value={f.oriented_on} onChange={set('oriented_on')} /></Field>
        <Field label="Last awareness refresher"><input type="date" max={ref?.today} className={inputCls()} value={f.refresher_on} onChange={set('refresher_on')} /></Field>
        {mode === 'info' && <label className={`self-end text-sm ${INK} inline-flex items-center gap-2`}><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />
          On the staff list (active)</label>}
      </div>}
      {mode !== 'info' && <div className="grid sm:grid-cols-2 gap-3">
        <YNSel label="Meets education?" v={f.meets_education} on={v => setF({ ...f, meets_education: v })} />
        <YNSel label="Meets training?" v={f.meets_training} on={v => setF({ ...f, meets_training: v })} />
        <YNSel label="Meets experience?" v={f.meets_experience} on={v => setF({ ...f, meets_experience: v })} />
        <YNSel label="Critical competencies current?" v={f.critical_current} on={v => setF({ ...f, critical_current: v })} />
        <Field label="Gap description" className="sm:col-span-2"><input className={inputCls()} value={f.gap_description} onChange={set('gap_description')} /></Field>
        <Field label="Action (training, coaching, supervised practice, reassignment)" className="sm:col-span-2"><input className={inputCls()} value={f.action} onChange={set('action')} /></Field>
        <Field label="Target date"><input type="date" className={inputCls()} value={f.target_date} onChange={set('target_date')} /></Field>
        <div />
        <Field label="Effectiveness result" hint="Within 3 months after the action"><select className={inputCls()} value={f.effectiveness} onChange={set('effectiveness')}>
          <option value="">— Not yet checked —</option><option>Competent</option><option>Not yet</option></select></Field>
        <Field label="Date checked"><input type="date" max={ref?.today} className={inputCls()} value={f.checked_on} onChange={set('checked_on')} /></Field>
      </div>}
      {mode !== 'info' && <p className={`text-xs ${MUTED} mt-3`}>A person with a gap in critical competencies works only under supervision until the gap is closed. Confirm effectiveness by observation, return demonstration, test or work results (AO-15).</p>}
    </Modal>
  );
}

/* ---------- one person ---------- */
function PersonDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: p, error, reload } = useApi<Person>(`/qms/registers/competence/personnel/${id}`);
  const [mode, setMode] = useState<'info' | 'assess' | null>(null);
  if (error) return <Drawer label="Person" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!p) return <Drawer label="Person" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const yn = (v: string | null) => v === 'Y' ? 'Yes' : v === 'N' ? <b className="text-rose-700 dark:text-rose-400">No</b> : <span className={MUTED}>Not yet checked</span>;
  const r = p.requirement;
  return (
    <Drawer label={p.name} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><GapBadge g={p.calc.gap} /><LicBadge p={p} />{!p.active && <Badge tone="gray">Not on the staff list</Badge>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{p.name}</h2><div className={`text-sm ${MUTED}`}>{p.position} · {p.section_code} · {p.employee_no}</div>
            <div className="mt-2"><Flags flags={p.calc.flags} /></div>
          </div>
          {p.canEdit && <button className={BTN_G} onClick={() => setMode('info')} aria-label="Edit details"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="p-5 space-y-6">
        <section className="space-y-2">
          <div className="flex items-center gap-2"><h3 className={`text-sm font-semibold ${INK} flex-1`}>Competence</h3>
            {p.canAssess && <button className={BTN_P} onClick={() => setMode('assess')}><UserCheck className="w-4 h-4" />Assess</button>}</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Info label="Education">{yn(p.meets_education)}</Info><Info label="Training">{yn(p.meets_training)}</Info>
            <Info label="Experience">{yn(p.meets_experience)}</Info><Info label="Critical competencies">{yn(p.critical_current)}</Info>
          </div>
          {(p.gap_description || p.action) && <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Info label="Gap">{p.gap_description}</Info><Info label="Action">{p.action}</Info><Info label="Target date">{fmtDate(p.target_date)}</Info>
            <Info label="Effectiveness">{p.effectiveness ?? 'Not yet checked'}</Info><Info label="Checked">{p.checked_on ? `${fmtDate(p.checked_on)} · ${p.checked_by_name ?? ''}` : ''}</Info></div>}
        </section>
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Info label="Orientation">{fmtDate(p.oriented_on) || 'Not recorded'}</Info><Info label="Last refresher">{fmtDate(p.refresher_on) || 'Not recorded'}</Info>
          <Info label="Refresher due">{fmtDate(p.calc.refresherDue)}</Info>
        </section>
        <section className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>Requirements of the position</h3>
          {r ? <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <Info label="Education">{r.education}</Info><Info label="License">{r.license}</Info><Info label="Training/ certifications">{r.training}</Info>
            <Info label="Critical competencies">{r.critical}{r.refresh_months ? ` (refresh every ${r.refresh_months} months)` : ''}</Info><Info label="Experience">{r.experience}</Info>
            <Info label="Last reviewed">{fmtDate(r.last_reviewed)}</Info></div>
            : <p className={`text-sm ${MUTED}`}>No requirements recorded for "{p.position}" in {p.section_code}. Add them under Position requirements.</p>}
        </section>
        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3>
          {!p.history?.length ? <p className={`text-sm ${MUTED}`}>No changes.</p> : <ul className="space-y-2">{p.history.map((h, i) => (
            <li key={i} className="text-xs"><b className={INK}>{h.how}</b> · {h.changed_by_name} · <span className={MUTED}>{fmtTs(h.changed_at)}</span>
              <div className={MUTED}>{Object.entries(h.next ?? {}).map(([k, v]) => `${LABEL[k] ?? k}: ${k === 'checked_by' ? '(set)' : v === null || v === '' ? '—' : String(v)}`).join(' · ')}</div></li>))}</ul>}
        </section>
      </div>
      {mode && <PersonForm p={p} mode={mode} onClose={() => setMode(null)} onSaved={() => reload()} />}
    </Drawer>
  );
}

/* ---------- monthly staff list (HRMU) ---------- */
interface Plan { errors: string[]; added: { employee_no: string; name: string; section_code: string }[]; changed: { employee_no: string; name: string; next: Record<string, unknown> }[];
  reactivated: { employee_no: string; name: string }[]; inactivated: { employee_no: string; name: string; section_code: string }[]; unchanged: number; hasLicenseColumn: boolean; }
function StaffListModal({ onClose }: { onClose: () => void }) {
  const { toast } = useSession();
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [err, setErr] = useState('');
  const preview = async () => { setErr(''); try { setPlan(await api<Plan>('POST', '/qms/registers/competence/staff-list/preview', { text })); } catch (x) { setErr((x as Error).message); } };
  const apply = async () => {
    setErr('');
    try { const r = await api<Record<string, number>>('POST', '/qms/registers/competence/staff-list/apply', { text });
      toast(`Staff list applied: ${r.added} added, ${r.changed} changed, ${r.inactivated} no longer on the list`); notifyChanged(); onClose(); } catch (x) { setErr((x as Error).message); }
  };
  const L = ({ title, rows }: { title: string; rows: { employee_no: string; name: string; extra?: string }[] }) => rows.length ? (
    <div><div className={`text-sm font-medium ${INK}`}>{title} ({rows.length})</div>
      <ul className={`text-xs ${MUTED} max-h-28 overflow-auto`}>{rows.map(r => <li key={r.employee_no}>{r.employee_no} · {r.name}{r.extra ? ` · ${r.extra}` : ''}</li>)}</ul></div>) : null;
  return (
    <Modal size="lg" title="Paste the monthly staff list" onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_S} onClick={preview} disabled={!text.trim()}>Preview</button>
        <button className={BTN_P} onClick={apply} disabled={!plan || plan.errors.length > 0}><Save className="w-4 h-4" />Apply</button></>}>
      <p className={`text-sm ${MUTED} mb-2`}>From the Kaagapay staff export in Excel, copy the columns <b>Employee No.</b>, <b>Name</b>, <b>Position</b>, <b>Section</b> (Subay section code) and,
        if available, <b>License expiry</b>, with the header row, and paste them here. People not on the list are marked inactive, never deleted. Assessments already entered are kept.</p>
      <textarea rows={8} className={`${inputCls()} font-mono text-xs`} value={text} onChange={e => { setText(e.target.value); setPlan(null); }}
        placeholder={'Employee No.\tName\tPosition\tSection\tLicense expiry\n…'} />
      {plan && <div className="mt-3 space-y-2">
        {plan.errors.length > 0 && <div className="rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-2 text-sm text-rose-800 dark:text-rose-300">
          <b>Fix these first:</b><ul className="list-disc ml-5">{plan.errors.slice(0, 10).map(e => <li key={e}>{e}</li>)}</ul></div>}
        <L title="New" rows={plan.added.map(r => ({ ...r, extra: r.section_code }))} />
        <L title="Changed" rows={plan.changed.map(r => ({ ...r, extra: Object.entries(r.next).map(([k, v]) => `${LABEL[k] ?? k}: ${v ?? '—'}`).join(', ') }))} />
        <L title="Back on the list" rows={plan.reactivated} />
        <L title="No longer on the list (will be marked inactive)" rows={plan.inactivated.map(r => ({ ...r, extra: r.section_code }))} />
        <p className={`text-xs ${MUTED}`}>{plan.unchanged} unchanged.{!plan.hasLicenseColumn && ' No license expiry column: license dates are left as they are.'}</p>
      </div>}
      {err && <p className="text-sm text-rose-700 dark:text-rose-400 mt-2">{err}</p>}
    </Modal>
  );
}

/* ---------- position requirements ---------- */
const RQ = ['position', 'section_code', 'education', 'license', 'training', 'critical', 'refresh_months', 'experience', 'last_reviewed'] as const;
function RequirementForm({ r, onClose }: { r?: CompRequirement; onClose: () => void }) {
  const { me, ref, toast } = useSession();
  const init = () => Object.fromEntries(RQ.map(k => [k, String(r?.[k] ?? (k === 'section_code' && me?.role === 'owner' ? me.section_code ?? '' : ''))])) as Record<(typeof RQ)[number], string>;
  const [f, setF] = useState(init);
  const [start] = useState(init);
  const [err, setErr] = useState('');
  const set = (k: (typeof RQ)[number]) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setErr('');
    if (!f.position.trim() || !f.section_code) { setErr('Enter the position and unit.'); return; }
    const body: Record<string, unknown> = {};
    for (const k of RQ) if (f[k] !== start[k] || !r) body[k] = f[k] === '' ? null : k === 'refresh_months' ? Number(f[k]) : f[k];
    try { if (r) await api('PATCH', `/qms/registers/competence/requirements/${r.id}`, body); else await api('POST', '/qms/registers/competence/requirements', body);
      toast('Saved'); notifyChanged(); onClose(); } catch (x) { setErr((x as Error).message); }
  };
  return (
    <Modal size="lg" title={r ? `Edit requirements: ${r.position}` : 'Add position requirements'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Position" required><input className={inputCls()} value={f.position} onChange={set('position')} /></Field>
        <Field label="Unit" required><select className={inputCls()} value={f.section_code} onChange={set('section_code')} disabled={me?.role === 'owner'}><option value="">—</option>
          {(ref?.sections ?? []).filter(s => s.active && s.code !== 'EXT').map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="Education (CSC qualification standard)"><input className={inputCls()} value={f.education} onChange={set('education')} /></Field>
        <Field label="License required"><input className={inputCls()} value={f.license} onChange={set('license')} /></Field>
        <Field label="Required training/ certifications" className="sm:col-span-2"><input className={inputCls()} value={f.training} onChange={set('training')} /></Field>
        <Field label="Critical competencies (patient safety)" className="sm:col-span-2"><input className={inputCls()} value={f.critical} onChange={set('critical')} /></Field>
        <Field label="Refresh interval (months)"><input type="number" min={1} max={120} className={inputCls()} value={f.refresh_months} onChange={set('refresh_months')} /></Field>
        <Field label="Experience"><input className={inputCls()} value={f.experience} onChange={set('experience')} /></Field>
        <Field label="Last reviewed" hint="Reviewed every year and when services, equipment, procedures or laws change"><input type="date" max={ref?.today} className={inputCls()} value={f.last_reviewed} onChange={set('last_reviewed')} /></Field>
      </div>
      {err && <p className="text-sm text-rose-700 dark:text-rose-400 mt-2">{err}</p>}
    </Modal>
  );
}
function RequirementsView({ d }: { d: CompetenceList }) {
  const { me } = useSession();
  const [edit, setEdit] = useState<CompRequirement | 'new' | null>(null);
  const can = (r: CompRequirement) => d.canManage || (me?.role === 'owner' && me.section_code === r.section_code);
  return (
    <Card>
      <div className="flex items-center gap-2 p-3"><span className={`text-sm ${MUTED} flex-1`}>F01 Requirements tab: what each position needs. Reviewed every year (AO-15).</span>
        {d.canEditRequirements && <button className={BTN_P} onClick={() => setEdit('new')}><FilePlus2 className="w-4 h-4" />Add position</button>}</div>
      {!d.requirements.length ? <Empty>No position requirements recorded yet.</Empty> : (
        <Table head={<><TH>Position</TH><TH>Unit</TH><TH>Education</TH><TH>License</TH><TH>Training</TH><TH>Critical competencies</TH><TH>Last reviewed</TH><TH /></>}>
          {d.requirements.map(r => (
            <tr key={r.id} className={`${ROW} ${can(r) ? 'cursor-pointer' : ''}`} onClick={() => can(r) && setEdit(r)}>
              <TD className={`text-sm ${INK}`}>{r.position}</TD><TD className="text-sm">{r.section_code}</TD><TD className="text-xs max-w-[160px]">{r.education}</TD>
              <TD className="text-xs max-w-[140px]">{r.license}</TD><TD className="text-xs max-w-[180px]">{r.training}</TD>
              <TD className="text-xs max-w-[200px]">{r.critical}{r.refresh_months ? <div className={MUTED}>every {r.refresh_months} months</div> : null}</TD>
              <TD className="text-sm whitespace-nowrap">{fmtDate(r.last_reviewed)}</TD><TD><Flags flags={r.calc.flags} /></TD></tr>))}
        </Table>)}
      {edit && <RequirementForm r={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

/* ---------- counts by section (everyone; the only view for those who may not see names) ---------- */
function BySectionView({ d }: { d: CompetenceList }) {
  return (
    <Card>
      <div className="p-3"><span className={`text-sm ${MUTED}`}>Counts only. Names are seen by HRMU and the head of each section (RA 10173).</span></div>
      {!d.bySection.length ? <Empty>No personnel in the matrix yet.</Empty> : (
        <Table head={<><TH>Section</TH><TH className="text-right">Personnel</TH><TH className="text-right">License expired</TH><TH className="text-right">Expiring (90 days)</TH>
          <TH className="text-right">Open gaps</TH><TH className="text-right">Refresher overdue</TH></>}>
          {d.bySection.map(s => <tr key={s.section} className={ROW}><TD className="text-sm">{s.section}</TD><TD className="text-right tabular-nums">{s.personnel}</TD>
            <TD className={`text-right tabular-nums ${s.licenseExpired ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''}`}>{s.licenseExpired}</TD>
            <TD className="text-right tabular-nums">{s.licenseExpiring}</TD><TD className="text-right tabular-nums">{s.gapsOpen}</TD><TD className="text-right tabular-nums">{s.refresherOverdue}</TD></tr>)}
        </Table>)}
    </Card>
  );
}

/* ---------- the tab ---------- */
export default function CompetenceTab() {
  const { data: d, error, reload } = useApi<CompetenceList>('/qms/registers/competence');
  const [view, setView] = useState<'people' | 'requirements' | 'sections' | null>(null);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [paste, setPaste] = useState(false);
  const rows = useMemo(() => (d?.rows ?? []).filter(p => {
    if (show === 'Inactive') { if (p.active) return false; }
    else if (!p.active) return false;
    else if (show === 'Gap open' ? p.calc.gap !== 'Yes' : show && !p.calc.flags.includes(show)) return false;
    if (q) { const s = q.toLowerCase(); if (![p.name, p.employee_no, p.position, p.section_code].some(x => x.toLowerCase().includes(s))) return false; }
    return true;
  }), [d, q, show]);
  if (error) return <Empty>{error}</Empty>;
  if (!d) return <Empty>Loading…</Empty>;
  const v = view ?? (d.seesNames ? 'people' : 'sections');
  const s = d.summary;
  const Stat = ({ label, value, f, tone }: { label: string; value: number; f: string; tone?: 'rose' | 'amber' }) => (
    <button disabled={!d.seesNames} onClick={() => { setShow(f); setView('people'); }} className={`text-left rounded-lg border px-3 py-2.5 enabled:hover:border-moss ${d.seesNames && show === f && v === 'people' ? 'ring-2 ring-moss/40' : ''} ${tone && value ? (tone === 'rose' ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30' : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30') : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-gray-900'}`}>
      <div className={`text-2xl font-semibold tabular-nums ${INK}`}>{value}</div><div className={`text-xs ${MUTED}`}>{label}</div></button>);
  const views = [...(d.seesNames ? [['people', 'Personnel']] : []), ['sections', 'By section'], ['requirements', `Position requirements${d.requirementsReviewDue ? ` (${d.requirementsReviewDue} review due)` : ''}`]] as [typeof v, string][];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
        <Stat label="Personnel" value={s.personnel} f="" /><Stat label="License expired" value={s.licenseExpired} f="License expired" tone="rose" />
        <Stat label="License expiring (90 days)" value={s.licenseExpiring} f="License expiring" tone="amber" /><Stat label="Open gaps" value={s.gapsOpen} f="Gap open" tone="amber" />
        <Stat label="Under supervision" value={s.supervision} f="Work under supervision" tone="rose" /><Stat label="Refresher overdue" value={s.refresherOverdue} f="Refresher overdue" tone="amber" />
        <Stat label="Gap actions late" value={s.actionsLate} f="Effectiveness check overdue" tone="amber" />
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3">
          <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-sm">
            {views.map(([k, l]) => <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 ${v === k ? 'bg-moss text-white' : `${INK} hover:bg-slate-50 dark:hover:bg-slate-800`}`}>{l}</button>)}</div>
          {v === 'people' && <>
            <input aria-label="Search" placeholder="Search name, employee no., position" className={`${INPUT} !w-60 !py-1.5`} value={q} onChange={x => setQ(x.target.value)} />
            <select aria-label="Show" className={`${INPUT} !w-auto !py-1.5`} value={show} onChange={x => setShow(x.target.value)}>
              <option value="">All active</option>{['License expired', 'License expiring', 'Gap open', 'Work under supervision', 'Gap, no action yet', 'Past target date', 'Effectiveness check overdue', 'Refresher overdue', 'Inactive'].map(x => <option key={x}>{x}</option>)}</select>
            <span className={`text-xs ${MUTED}`}>{rows.length} shown</span></>}
          <span className="flex-1" />
          {d.canManage && <><a className={BTN_S} href="/api/qms/registers/competence.csv"><Download className="w-4 h-4" />CSV</a>
            <button className={BTN_S} onClick={() => setPaste(true)}><ClipboardPaste className="w-4 h-4" />Paste staff list</button>
            <button className={BTN_P} onClick={() => setAdding(true)}><FilePlus2 className="w-4 h-4" />Add person</button></>}
        </div>
        {v === 'people' && (!rows.length ? <Empty>{d.rows?.length ? 'No one matches.' : 'No personnel yet. HRMU pastes the staff list from Kaagapay.'}</Empty> : (
          <Table head={<><TH>Name</TH><TH>Position</TH><TH>Unit</TH><TH>License</TH><TH>Refresher due</TH><TH>Competence</TH><TH>Flags</TH></>}>
            {rows.map(p => (
              <tr key={p.id} className={`${ROW} cursor-pointer`} onClick={() => setOpenId(p.id)}>
                <TD><div className={`text-sm ${INK}`}>{p.name}</div><div className={`text-[11px] ${MUTED}`}>{p.employee_no}</div></TD>
                <TD className="text-sm">{p.position}</TD><TD className="text-sm">{p.section_code}</TD><TD><LicBadge p={p} /></TD>
                <TD className="text-sm whitespace-nowrap">{p.calc.refresherDue ? fmtDate(p.calc.refresherDue) : <span className={`text-xs ${MUTED}`}>Not recorded</span>}</TD>
                <TD><GapBadge g={p.calc.gap} /></TD><TD className="max-w-[220px]"><Flags flags={p.calc.flags} /></TD>
              </tr>))}
          </Table>))}
      </Card>
      {v === 'sections' && <BySectionView d={d} />}
      {v === 'requirements' && <RequirementsView d={d} />}
      {openId && <PersonDrawer key={openId} id={openId} onClose={() => { setOpenId(null); reload(); }} />}
      {adding && <PersonForm mode="add" onClose={() => setAdding(false)} onSaved={id => { reload(); setOpenId(id); }} />}
      {paste && <StaffListModal onClose={() => { setPaste(false); reload(); }} />}
    </div>
  );
}
