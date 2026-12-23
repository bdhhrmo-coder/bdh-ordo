// One entry of the ROA Register: all F03 columns, calculated values, flags, Risk Owner's status update, SIR link, history.
import { FilePlus2, Link2, Pencil, Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, ControlNo, Drawer, Empty, Field, inputCls } from '../../components/ui';
import { api, notifyChanged, useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { BTN_G, BTN_P, BTN_S, INK, MUTED } from '../../lib/ui';
import ActionForm from './ActionForm';
import { HistoryList, Info, isRecorder } from './qmsBits';
import { CTL, Flags, OCC, RatingBadge, SEV, type Roa, type RoaList } from './registerBits';
import RoaForm from './RoaForm';

const label = (labels: string[], v: number | null) => (v ? labels[v - 1] : null);
const OWNER_LABEL: Record<string, string> = { rtap_status: 'RTAP status', rtap_done_on: 'RTAP date completed', opp_status: 'Opportunity action status', opp_done_on: 'Opportunity date completed' };

export default function RoaDrawer({ id, meta, onClose, openAction }: { id: string; meta: RoaList; onClose: () => void; openAction: (id: string) => void }) {
  const { me, toast } = useSession();
  const { data: x, error, reload } = useApi<Roa>(`/qms/registers/roa/${id}`);
  const [edit, setEdit] = useState(false);
  const [openSir, setOpenSir] = useState(false);
  const [w, setW] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  useEffect(() => { if (x) setW(Object.fromEntries(meta.ownerFields.map(k => [k, String((x as unknown as Record<string, unknown>)[k] ?? '')]))); }, [x, meta.ownerFields]);

  if (error) return <Drawer label="ROA entry" onClose={onClose}><Empty>{error}</Empty></Drawer>;
  if (!x) return <Drawer label="ROA entry" onClose={onClose}><Empty>Loading…</Empty></Drawer>;
  const full = meta.canCreate;
  const ownerOnly = !full && !!x.editable?.length;
  const changed = meta.ownerFields.some(k => w[k] !== String((x as unknown as Record<string, unknown>)[k] ?? ''));
  const c = x.calc;

  const saveOwner = async () => {
    setErr('');
    const body: Record<string, string | null> = {};
    for (const k of meta.ownerFields) if (w[k] !== String((x as unknown as Record<string, unknown>)[k] ?? '')) body[k] = k === 'remarks' ? w[k] : (w[k] || null);
    try { await api('PATCH', `/qms/registers/roa/${x.id}`, body); toast('Status updated'); reload(); notifyChanged(); } catch (e) { setErr((e as Error).message); }
  };
  const link = async (actionId: string) => {
    try { await api('POST', `/qms/registers/roa/${x.id}/link-sir`, { action_id: actionId }); toast('SIR linked'); reload(); notifyChanged(); }
    catch (e) { setErr((e as Error).message); }
  };

  return (
    <Drawer label={`ROA entry ${x.ref_no}`} onClose={onClose}>
      <header className="sticky top-0 z-10 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2"><ControlNo>{x.ref_no}</ControlNo>
              <Badge tone={x.validation === 'Dropped' ? 'gray' : x.validation === 'For validation' ? 'blue' : 'green'}>{x.validation}</Badge>
              {x.unit && <span className={`text-xs ${MUTED}`}>{x.unit}</span>}</div>
            <h2 className={`mt-1 font-semibold ${INK}`}>{x.issue || x.risk_desc || x.opp_desc}</h2>
            <div className="mt-2"><Flags flags={c.flags} /></div>
          </div>
          {full && <button className={BTN_G} onClick={() => setEdit(true)} aria-label="Edit"><Pencil className="w-4 h-4" /></button>}
          <button className={BTN_G} onClick={onClose} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
      </header>

      <div className="p-5 space-y-6">
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Info label="Source">{x.source}</Info><Info label="Compliance status">{x.comp_status}</Info><Info label="Risk type">{x.risk_type}</Info>
          <Info label="Risk owner">{[x.risk_owner, x.owner_section].filter(Boolean).join(' · ')}</Info>
          <Info label="Updated">{x.updated_at ? `${fmtDate(x.updated_at.slice(0, 10))} by ${x.updated_by_name ?? '—'}` : 'Not yet'}</Info>
        </section>

        {(x.risk_desc || x.causal_factors) && <section className="space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Risk</h3>
          <Info label="Description (cause → event → consequence)">{x.risk_desc}</Info>
          <Info label="Causal factor(s)">{x.causal_factors}</Info>
          <Info label="Existing controls">{x.existing_controls}</Info>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Info label="Occurrence">{label(OCC, x.occ)}</Info><Info label="Severity">{label(SEV, x.sev)}</Info><Info label="Degree of control">{label(CTL, x.ctl)}</Info>
            <Info label="RS · rating"><span className="inline-flex items-center gap-2">{c.rs ?? '—'} <RatingBadge r={c.rating} /></span></Info>
            <Info label="Basis of rating">{x.basis}</Info><Info label="Reported to COH">{fmtDate(x.coh_reported_on)}</Info>
          </div>
          <Info label="Risk treatment action plan (RTAP)">{x.rtap}</Info>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Info label="Residual RS · rating"><span className="inline-flex items-center gap-2">{c.residualRs ?? '—'} <RatingBadge r={c.residualRating} /></span></Info>
            <Info label="RTAP target">{fmtDate(x.rtap_target)}</Info><Info label="RTAP status">{x.rtap_status}</Info><Info label="Completed">{fmtDate(x.rtap_done_on)}</Info>
            <Info label="Effectiveness">{x.rtap_effect}</Info>
          </div>
          <Info label="Contingency plan">{x.contingency}</Info>
        </section>}

        {x.opp_desc && <section className="space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Opportunity</h3>
          <Info label="Description">{x.opp_desc}</Info>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Info label="OS · rating"><span className="inline-flex items-center gap-2">{c.os ?? '—'} <RatingBadge r={c.oppRating} /></span></Info>
            <Info label="Feasibility (I to X)">{x.opp_scores?.map(v => v ?? '–').join(' ') ?? ''}</Info>
            <Info label="Management decision">{x.opp_decision}</Info><Info label="Owner">{x.opp_owner}</Info>
            <Info label="Target">{fmtDate(x.opp_target)}</Info><Info label="Status">{x.opp_status}</Info><Info label="Completed">{fmtDate(x.opp_done_on)}</Info>
            <Info label="Result">{x.opp_result}</Info>
          </div>
          <Info label="Action plan and expected result">{x.opp_plan}</Info>
        </section>}
        {x.remarks && <Info label="Remarks">{x.remarks}</Info>}

        {ownerOnly && <section className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-3">
          <h3 className={`text-sm font-semibold ${INK}`}>Update the status of your actions</h3>
          <p className={`text-xs ${MUTED}`}>Quarterly, within 10 working days after the quarter (AO-03 Step 14). Other changes go through the Document Controller.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {meta.ownerFields.map(k => k === 'remarks'
              ? <Field key={k} label="Remarks on the status" className="sm:col-span-2" hint="What was done, what is pending, or why it is delayed"><textarea rows={2} className={inputCls()} value={w[k] ?? ''} onChange={e => setW({ ...w, [k]: e.target.value })} /></Field>
              : <Field key={k} label={OWNER_LABEL[k] ?? k}>{k.endsWith('_on')
              ? <input type="date" className={inputCls()} value={w[k] ?? ''} onChange={e => setW({ ...w, [k]: e.target.value })} />
              : <select className={inputCls()} value={w[k] ?? ''} onChange={e => setW({ ...w, [k]: e.target.value })}><option value="">—</option>{meta.lists.action_status.map(s => <option key={s}>{s}</option>)}</select>}</Field>)}
          </div>
          {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
          <button className={BTN_P} disabled={!changed} onClick={saveOwner}><Save className="w-4 h-4" />Save status</button>
        </section>}

        <section className="space-y-2">
          <h3 className={`text-sm font-semibold ${INK}`}>SIR</h3>
          {x.sir_action_id ? <button className={`${BTN_S} !py-1`} onClick={() => openAction(x.sir_action_id!)}><Link2 className="w-4 h-4" />{x.sir_ref}</button>
            : x.rtap_effect === 'Not effective' && meta.canLinkSir && isRecorder(me)
              ? <><p className={`text-xs ${MUTED}`}>The RTAP was evaluated not effective: issue an SIR (AO-03 Step 15).</p>
                <button className={BTN_S} onClick={() => setOpenSir(true)}><FilePlus2 className="w-4 h-4" />Open SIR</button></>
              : <p className={`text-sm ${MUTED}`}>None linked.</p>}
          {err && !ownerOnly && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        </section>

        <section><h3 className={`text-sm font-semibold ${INK} mb-2`}>History</h3><HistoryList rows={x.history} /></section>
      </div>
      {edit && <RoaForm edit={x} meta={meta} onClose={() => setEdit(false)} onSaved={() => reload()} />}
      {openSir && <ActionForm preset={{ kind: 'SIR', source: 'Risk action not effective', source_ref: x.ref_no, title: `RTAP not effective: ${x.ref_no}`,
        section_code: x.owner_section ?? '', detected_on: '' }} onClose={() => setOpenSir(false)} onSaved={newId => link(newId)} />}
    </Drawer>
  );
}
