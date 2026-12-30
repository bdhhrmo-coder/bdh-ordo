// Recommended email response, from the hospital's Email Response Matrix (BDH-ADM-ARTA-01, imported
// into data/emailMatrix.json by scripts/import_email_matrix.py). BDH Atiman does not send email:
// staff check the text, fill what is still in [BRACKETS], copy it and send it from the official account.
import { Check, ChevronDown, Copy, Mail } from 'lucide-react';
import { useMemo, useState } from 'react';
import matrix from '../../data/emailMatrix.json';
import { Badge } from '../../components/ui';
import { useSession } from '../../lib/session';
import type { Doc } from '../../lib/types';
import { FAINT, INK, INPUT, MUTED } from '../../lib/ui';

type Template = { code: string; type: string; stage: string; title: string; whenToUse?: string; subject: string; body: string };
type Variant = { code: string; type: string; title: string; status?: string; useWhen?: string; text: string };
const TEMPLATES = matrix.templates as Template[];
/** Part II-B of the Matrix (Rev. 1 onwards): what to record in BDH Atiman for each email status phrase. */
const RECORDING = ((matrix as { recording?: Record<string, string> }).recording ?? {});
const VARIANTS = matrix.variants as Variant[];
const TYPES = ['Communication', 'Request', 'Complaint', 'General'];
const STAGES = ['Acknowledgement', 'Update', 'Status', 'Follow-Up', 'Final Closure'];

const longDate = (s: string | null | undefined) => {
  if (!s) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
};

/** Which stage fits the record right now (staff can pick another). */
export function suggestStage(d: Doc): string {
  if (['Released', 'Closed'].includes(d.status)) return 'Final Closure';
  if (!d.acknowledged_on) return 'Acknowledgement';
  if (d.status === 'Returned') return 'Follow-Up';
  if (d.status === 'Received') return 'Update';
  return 'Status';
}

/** Status phrase (Part II) that each template conveys when no situation paragraph is chosen. */
const DEFAULT_PHRASE: Record<string, Record<string, string>> = {
  Communication: { Acknowledgement: 'Received – For Evaluation', Update: 'Under Evaluation', Status: 'Under Evaluation', 'Follow-Up': 'Awaiting Additional Information', 'Final Closure': 'Closed' },
  Request: { Acknowledgement: 'Received – For Evaluation', Update: 'Under Processing', Status: 'Under Processing', 'Follow-Up': 'Incomplete – Additional Requirement Required', 'Final Closure': 'Closed' },
  Complaint: { Acknowledgement: 'Received – For Evaluation', Update: 'Under Evaluation', Status: 'Under Evaluation', 'Follow-Up': 'Awaiting Additional Information', 'Final Closure': 'Closed' },
  General: { Acknowledgement: 'Received – For Evaluation', Update: 'Under Processing', Status: 'Under Processing', 'Follow-Up': 'Awaiting Additional Information', 'Final Closure': 'Closed' }
};

/** What to record in BDH Atiman after sending: the chosen situation paragraph's status wins, then a referral, then the template default. */
export function afterSending(d: Doc, type: string, stage: string, variantStatus?: string) {
  const phrase = variantStatus
    ?? (stage === 'Final Closure' && d.referred ? 'Referred to Proper Office' : DEFAULT_PHRASE[type]?.[stage]);
  if (!phrase) return null;
  const lines = phrase.split(' / ').map(p => p.trim()).filter(p => RECORDING[p] && !/^Same as /.test(RECORDING[p])).map(p => ({ phrase: p, todo: RECORDING[p] }));
  if (!lines.length) return null;
  const ack = stage === 'Acknowledgement' && !d.acknowledged_on && !lines.some(l => /Acknowledged today/.test(l.todo));
  return { phrase, lines, ack };
}

/** Copy that also works on the hospital's plain-HTTP address, where navigator.clipboard is unavailable. */
async function copyText(text: string) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall back */ }
  const t = document.createElement('textarea');
  t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
  document.body.appendChild(t); t.select();
  const ok = document.execCommand('copy'); document.body.removeChild(t); return ok;
}

const leftovers = (s: string) => (s.match(/\[[^\][]*(\[[^\]]*\][^\][]*)*\]/g) ?? []).length;
const optionalLines = (s: string) => s.split('\n').filter(l => l.startsWith('« ')).length;

export default function EmailResponse({ doc }: { doc: Doc }) {
  const { me, ref } = useSession();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(doc.transaction_type && TYPES.includes(doc.transaction_type) ? doc.transaction_type : 'General');
  const [stage, setStage] = useState(suggestStage(doc));
  const [variant, setVariant] = useState('');
  const [edits, setEdits] = useState<Record<string, { subject: string; body: string }>>({});
  const [copied, setCopied] = useState('');

  const setting = (k: string) => ref?.settings.find(s => s.key === k)?.value;
  const office = ref?.sections.find(s => s.code === doc.office_code)?.name ?? null;
  const sla = doc.transaction_type && doc.classification ? setting(`SLA_${doc.transaction_type}_${doc.classification}`) : undefined;

  /** Replace the placeholders BDH Atiman already knows; leave the rest for staff. */
  const fill = useMemo(() => {
    const received = longDate(doc.transaction_type === 'Request' ? (doc.clock_start ?? doc.date_received) : doc.date_received);
    const pairs: [RegExp, string | null | undefined][] = [
      [/\[REFERENCE NUMBER\]/g, doc.control_no],
      [/\[DATE RECEIVED\]/g, received],
      [/\[SUBJECT\/MATTER(, STATED NEUTRALLY AND AS DESCRIBED BY THE COMPLAINANT)?\]/g, doc.subject],
      [/\[NAME OF CLIENT\/SENDER\]/g, doc.sender || null],
      [/\[RESPONSIBLE OFFICE\/UNIT\]/g, office],
      [/\[DATE OF EXPECTED COMPLETION\]/g, longDate(doc.deadline)],
      [/\[PROCESSING PERIOD\]/g, sla],
      [/\[Simple \/ Complex \/ Highly Technical\]/g, doc.classification],
      [/\[TRANSACTION TYPE\]/g, doc.transaction_type],
      [/\[NAME OF PROPER OFFICE\/AGENCY\]/g, doc.referred ? doc.referred_to : null],
      [/\[NAME OF SIGNATORY\]/g, me?.full_name],
      [/\[POSITION\]/g, me?.position || null]
    ];
    const email = setting('EMAIL_OFFICE_EMAIL'), tel = setting('EMAIL_OFFICE_TEL'), pacd = setting('EMAIL_PACD_CONTACT');
    return (s: string) => {
      let out = s;
      for (const [re, v] of pairs) if (v) out = out.replace(re, v);
      out = out.replace(/Email: \[CONTACT DETAILS\]\s*\|\s*Tel\. No\.: \[CONTACT DETAILS\]/g, `Email: ${email ?? '[CONTACT DETAILS]'}  |  Tel. No.: ${tel ?? '[CONTACT DETAILS]'}`);
      if (pacd) out = out.replace(/\(PACD\) at \[CONTACT DETAILS\]/g, `(PACD) at ${pacd}`);
      return out;
    };
  }, [doc, me, ref]); // eslint-disable-line react-hooks/exhaustive-deps

  const tpl = TEMPLATES.find(t => t.type === type && t.stage === stage)!;
  const key = tpl.code;
  const subject = edits[key]?.subject ?? fill(tpl.subject);
  const body = edits[key]?.body ?? fill(tpl.body);
  const variants = VARIANTS.filter(v => v.type === type);
  const v = variants.find(x => x.code === variant);
  const missing = leftovers(subject) + leftovers(body);
  const optional = optionalLines(body);
  const after = afterSending(doc, type, stage, v?.status);

  const doCopy = async (what: string, text: string) => { if (await copyText(text)) { setCopied(what); setTimeout(() => setCopied(''), 1800); } };
  const edit = (patch: Partial<{ subject: string; body: string }>) => setEdits({ ...edits, [key]: { subject, body, ...patch } });
  const CopyBtn = ({ what, text, label }: { what: string; text: string; label: string }) => (
    <button type="button" onClick={() => doCopy(what, text)}
      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-moss hover:text-brand dark:hover:text-pebble">
      {copied === what ? <><Check className="w-3 h-3 text-moss" />Copied</> : <><Copy className="w-3 h-3" />{label}</>}
    </button>
  );

  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-800">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center gap-2.5 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg">
        <Mail className="w-4 h-4 text-brand dark:text-pebble shrink-0" />
        <span className={`text-sm font-semibold ${INK}`}>Recommended email response</span>
        <Badge tone="brand" className="font-mono !text-[10px]">{tpl.code}</Badge>
        <span className={`text-xs ${MUTED} hidden sm:inline`}>{stage}</span>
        <ChevronDown className={`w-4 h-4 ml-auto ${FAINT} transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs"><span className={`block mb-1 font-medium ${MUTED}`}>Transaction type</span>
              <select className={`${INPUT} !py-1.5 !text-sm`} value={type} onChange={e => { setType(e.target.value); setVariant(''); }}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></label>
            <label className="text-xs"><span className={`block mb-1 font-medium ${MUTED}`}>Response stage</span>
              <select className={`${INPUT} !py-1.5 !text-sm`} value={stage} onChange={e => setStage(e.target.value)}>{STAGES.map(s => <option key={s}>{s}{s === suggestStage(doc) ? ' (suggested)' : ''}</option>)}</select></label>
          </div>
          {!doc.transaction_type && <p className={`text-xs ${MUTED}`}>This record has no ARTA transaction type, so the General templates are shown.</p>}
          {tpl.whenToUse && <p className={`text-xs ${MUTED}`}><b className={INK}>When to use:</b> {tpl.whenToUse}</p>}

          <div>
            <div className="flex items-center justify-between mb-1"><span className={`text-xs font-medium ${MUTED}`}>Subject</span><CopyBtn what="subject" text={subject} label="Copy subject" /></div>
            <input className={`${INPUT} !py-1.5 !text-sm`} value={subject} onChange={e => edit({ subject: e.target.value })} aria-label="Email subject" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1"><span className={`text-xs font-medium ${MUTED}`}>Message</span><CopyBtn what="body" text={body} label="Copy message" /></div>
            <textarea className={`${INPUT} !text-[13px] leading-relaxed font-mono`} rows={14} value={body} onChange={e => edit({ body: e.target.value })} aria-label="Email message" />
          </div>

          {(missing > 0 || optional > 0) && (
            <p role="status" className="rounded-md bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-300">
              Before sending: {missing > 0 && <>fill the <b>{missing}</b> item{missing > 1 ? 's' : ''} still in [BRACKETS]</>}{missing > 0 && optional > 0 && '; '}
              {optional > 0 && <>keep or delete the <b>{optional}</b> optional paragraph{optional > 1 ? 's' : ''} marked «</>}.
            </p>
          )}

          {variants.length > 0 && (
            <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <label className="text-xs block"><span className={`block mb-1 font-medium ${MUTED}`}>Situation paragraph ({type === 'Request' ? 'Part V' : 'Part VI'}, optional)</span>
                <select className={`${INPUT} !py-1.5 !text-sm`} value={variant} onChange={e => setVariant(e.target.value)}>
                  <option value="">Choose a situation…</option>{variants.map(x => <option key={x.code} value={x.code}>{x.code} — {x.title}</option>)}</select></label>
              {v && <>
                <p className={`text-xs ${MUTED}`}>{v.useWhen && <>Use when: {v.useWhen} </>}{v.status && <>Status: <b className={INK}>{v.status}</b>.</>} Paste it in place of the matching paragraph of the message.</p>
                <div className={`whitespace-pre-wrap rounded bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[13px] ${INK}`}>{fill(v.text)}</div>
                <CopyBtn what="variant" text={fill(v.text)} label="Copy paragraph" />
              </>}
            </div>
          )}
          {after && (
            <div role="note" className="rounded-md bg-pebble/30 dark:bg-moss/10 border border-pebble dark:border-moss/40 px-3 py-2 text-xs space-y-1">
              <p className={INK}><b>After sending, record it in BDH Atiman.</b> Status in this email: <b>{after.phrase}</b>{v ? ' (from the situation paragraph)' : ''}.</p>
              <ul className={`list-disc pl-4 ${MUTED} space-y-0.5`}>
                {after.ack && <li>Click <b className={INK}>Acknowledged today</b>.</li>}
                {after.lines.map(l => <li key={l.phrase}>{after.lines.length > 1 && <>{l.phrase}: </>}{l.todo}</li>)}
              </ul>
            </div>
          )}
          <p className={`text-[11px] ${FAINT}`}>From {matrix.source} (Part II-B for recording the status). BDH Atiman does not send email: send it from the office's official account, then record what you did.</p>
        </div>
      )}
    </section>
  );
}
