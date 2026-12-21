// Add or edit an entry of the Risks and Opportunities Register (BDH-ADM-AO-03F03 Rev 1), grouped as in the Excel.
// RS, ratings and OS are shown as a preview; the server calculates the stored values (src/registers.js).
import { Save } from 'lucide-react';
import { useState } from 'react';
import { Field, Modal, ValidationSummary, inputCls } from '../../components/ui';
import { api, notifyChanged } from '../../lib/api';
import { useSession } from '../../lib/session';
import { BTN_P, BTN_S, INK, MUTED } from '../../lib/ui';
import { CTL, OCC, RatingBadge, SEV, type Roa, type RoaList } from './registerBits';

const TEXT = ['source', 'unit', 'issue', 'comp_status', 'existing_controls', 'risk_type', 'causal_factors', 'risk_desc', 'basis', 'coh_reported_on', 'rtap', 'contingency',
  'risk_owner', 'owner_section', 'rtap_target', 'rtap_status', 'rtap_done_on', 'rtap_effect', 'opp_desc', 'opp_decision', 'opp_plan', 'opp_owner', 'opp_target',
  'opp_status', 'opp_done_on', 'opp_result', 'remarks', 'validation'] as const;
const NUM = ['occ', 'sev', 'ctl', 'r_occ', 'r_sev', 'r_ctl'] as const;
type F = Record<(typeof TEXT)[number] | (typeof NUM)[number], string> & { opp_scores: string[] };

// Preview only, same rule as F03 column O / W (server/src/registers.js is the source of truth)
const score = (a: string, b: string, c: string) => (a && b && c ? Number(a) * Number(b) * Number(c) : null);
const rate = (rs: number | null, sev: string, nc: boolean) => nc ? 'High' : rs == null ? null : rs >= 65 ? 'High' : rs >= 28 || sev === '5' ? 'Moderate' : 'Low';

export default function RoaForm({ edit, meta, onClose, onSaved }: { edit?: Roa; meta: RoaList; onClose: () => void; onSaved: (id: string) => void }) {
  const { ref, toast } = useSession();
  const init = (): F => {
    const o = Object.fromEntries([...TEXT, ...NUM].map(k => [k, edit ? String((edit as unknown as Record<string, unknown>)[k] ?? '') : ''])) as unknown as F;
    o.opp_scores = (edit?.opp_scores ?? Array(10).fill(null)).map(v => (v == null ? '' : String(v)));
    if (!edit) o.validation = 'For validation';
    return o;
  };
  const [f, setF] = useState<F>(init);
  const [start] = useState<F>(init);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const sections = (ref?.sections ?? []).filter(s => s.active);
  const L = meta.lists;
  const rs = score(f.occ, f.sev, f.ctl), rr = rate(rs, f.sev, f.comp_status === 'NC');
  const rrs = score(f.r_occ, f.r_sev, f.r_ctl), rrr = rate(rrs, f.r_sev, false);
  const os = f.opp_scores.every(Boolean) ? f.opp_scores.reduce((t, v, i) => t + Number(v) * meta.indicators[i][2], 0) : null;
  const oppR = os == null ? null : os >= 90 ? 'Excellent' : os >= 60 ? 'Fair' : 'Poor';

  const sel = (k: keyof F, values: string[], blank = '—') => (
    <select className={inputCls()} value={f[k] as string} onChange={set(k)}><option value="">{blank}</option>{values.map(v => <option key={v}>{v}</option>)}</select>);
  const num = (k: keyof F, labels: string[]) => (
    <select className={inputCls()} value={f[k] as string} onChange={set(k)}><option value="">—</option>{labels.map((l, i) => <option key={l} value={String(i + 1)}>{l}</option>)}</select>);
  const area = (k: keyof F, rows = 2) => <textarea rows={rows} className={inputCls()} value={f[k] as string} onChange={set(k)} />;
  const date = (k: keyof F) => <input type="date" className={inputCls()} value={f[k] as string} onChange={set(k)} />;
  const H = ({ children }: { children: string }) => <h3 className={`sm:col-span-2 lg:col-span-3 pt-2 text-xs font-semibold uppercase tracking-wide ${MUTED}`}>{children}</h3>;

  const save = async () => {
    const e: Record<string, string> = {};
    if (!f.issue.trim() && !f.risk_desc.trim() && !f.opp_desc.trim()) e.issue = 'Enter the issue, a risk or an opportunity.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = {};
    for (const k of [...TEXT, ...NUM]) {
      if (k === 'validation' && !edit) continue;
      if (f[k] !== start[k]) body[k] = f[k] === '' ? null : (NUM as readonly string[]).includes(k) ? Number(f[k]) : f[k];
    }
    if (f.opp_scores.join('|') !== start.opp_scores.join('|')) body.opp_scores = f.opp_scores.some(Boolean) ? f.opp_scores.map(v => (v ? Number(v) : null)) : null;
    try {
      if (edit) {
        if (Object.keys(body).length) await api('PATCH', `/qms/registers/roa/${edit.id}`, body);
        toast('Saved'); notifyChanged(); onSaved(edit.id);
      } else {
        const r = await api<{ id: string; ref_no: string }>('POST', '/qms/registers/roa', body);
        toast(`${r.ref_no} added for validation`); notifyChanged(); onSaved(r.id);
      }
      onClose();
    } catch (er) { setErrors({ server: (er as Error).message }); }
  };

  return (
    <Modal size="lg" title={edit ? `Edit ${edit.ref_no}` : 'New ROA entry'} onClose={onClose}
      footer={<><button className={BTN_S} onClick={onClose}>Cancel</button><button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Save</button></>}>
      <ValidationSummary errors={errors} />
      <p className={`text-xs ${MUTED}`}>No patient or employee names (RA 10173): use positions or case numbers. {edit ? '' : 'New entries start “For validation”; the ROA Team validates them.'}</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <H>Identification</H>
        {edit && <Field label="Validation status">{sel('validation', L.validation, '—')}</Field>}
        <Field label="Source">{sel('source', L.source)}</Field>
        <Field label="Unit/ Process">{sel('unit', meta.units)}</Field>
        <Field label="Compliance status (F/P/NC)" hint="NC rates the risk High">{sel('comp_status', L.comp_status)}</Field>
        <Field label="Issue/ interested party and requirement/ obligation/ aspect" error={errors.issue} className="sm:col-span-2 lg:col-span-3">{area('issue')}</Field>

        <H>Risk</H>
        <Field label="Risk type (A02)">{sel('risk_type', L.risk_type)}</Field>
        <Field label="Causal factor(s)" className="lg:col-span-2">{area('causal_factors')}</Field>
        <Field label="Description of risk (cause → event → consequence)" className="sm:col-span-2 lg:col-span-3">{area('risk_desc', 3)}</Field>
        <Field label="Existing controls/ mitigating measures" className="sm:col-span-2 lg:col-span-3">{area('existing_controls')}</Field>

        <H>Risk assessment (A01)</H>
        <Field label="Occurrence">{num('occ', OCC)}</Field>
        <Field label="Severity">{num('sev', SEV)}</Field>
        <Field label="Degree of control">{num('ctl', CTL)}</Field>
        <Field label="Basis of rating">{sel('basis', L.basis)}</Field>
        <Field label="Date reported to COH" hint="High or Severity 5: within 1 working day">{date('coh_reported_on')}</Field>
        <div className={`text-sm ${INK} self-end pb-2`}>RS <b>{rs ?? '—'}</b> · <RatingBadge r={rr} /></div>

        <H>Treatment, residual risk and contingency</H>
        <Field label="Risk treatment action plan (RTAP)" className="sm:col-span-2 lg:col-span-3">{area('rtap')}</Field>
        <Field label="Residual occurrence">{num('r_occ', OCC)}</Field>
        <Field label="Residual severity">{num('r_sev', SEV)}</Field>
        <Field label="Residual control">{num('r_ctl', CTL)}</Field>
        <div className={`text-sm ${INK} sm:col-span-2 lg:col-span-3`}>Residual RS <b>{rrs ?? '—'}</b> · <RatingBadge r={rrr} /></div>
        <Field label="Contingency plan" hint="Needed when the residual is Moderate/ High, or Severity is 5" className="sm:col-span-2 lg:col-span-3">{area('contingency')}</Field>

        <H>Monitoring of risk actions</H>
        <Field label="Risk owner (position)"><input className={inputCls()} value={f.risk_owner} onChange={set('risk_owner')} /></Field>
        <Field label="Risk owner's section" hint="That section head sees this entry and updates its status">
          <select className={inputCls()} value={f.owner_section} onChange={set('owner_section')}><option value="">—</option>{sections.map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label="RTAP target date">{date('rtap_target')}</Field>
        <Field label="RTAP status">{sel('rtap_status', L.action_status)}</Field>
        <Field label="RTAP date completed">{date('rtap_done_on')}</Field>
        <Field label="RTAP effectiveness">{sel('rtap_effect', L.effectiveness)}</Field>

        <H>Opportunity</H>
        <Field label="Description of opportunity (as an action item)" className="sm:col-span-2 lg:col-span-3">{area('opp_desc')}</Field>
        <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-2 sm:grid-cols-5 gap-2">
          {meta.indicators.map(([code, name, w], i) => (
            <label key={code} className="text-xs" title={`${name} (weight ${w})`}><span className={`block mb-1 ${MUTED} truncate`}>{code} ×{w}</span>
              <select aria-label={`${code} ${name}`} className={inputCls()} value={f.opp_scores[i]} onChange={e => { const s = [...f.opp_scores]; s[i] = e.target.value; setF({ ...f, opp_scores: s }); }}>
                <option value="">—</option>{[1, 2, 3, 4].map(n => <option key={n}>{n}</option>)}</select></label>))}
        </div>
        <div className={`text-sm ${INK} sm:col-span-2 lg:col-span-3`}>OS <b>{os ?? '—'}</b> · <RatingBadge r={oppR} /> <span className={`text-xs ${MUTED}`}>Feasibility 1-4 per A01 Part 2; all ten needed.</span></div>
        <Field label="Management decision">{sel('opp_decision', L.decision)}</Field>
        <Field label="Opportunity action owner (position)"><input className={inputCls()} value={f.opp_owner} onChange={set('opp_owner')} /></Field>
        <Field label="Opportunity target date">{date('opp_target')}</Field>
        <Field label="Opportunity action plan and expected result" className="sm:col-span-2 lg:col-span-3">{area('opp_plan')}</Field>
        <Field label="Opportunity action status">{sel('opp_status', L.action_status)}</Field>
        <Field label="Opportunity date completed">{date('opp_done_on')}</Field>
        <Field label="Opportunity result">{sel('opp_result', L.opp_result)}</Field>

        <Field label="Remarks" className="sm:col-span-2 lg:col-span-3">{area('remarks')}</Field>
      </div>
    </Modal>
  );
}
