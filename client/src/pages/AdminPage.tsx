// Administration (admin role): users, deadlines and settings, holidays, offices, number series.
import { KeyRound, Plus, Save, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Badge, Card, Empty, Field, Modal, PageHeader, TD, TH, Table, Tabs, inputCls } from '../components/ui';
import { api, useApi } from '../lib/api';
import { fmtDate, fmtTs } from '../lib/format';
import { useSession } from '../lib/session';
import { ROLE_LABEL, type Role } from '../lib/types';
import { BTN_P, BTN_S, BTN_XS, INK, INPUT, MUTED } from '../lib/ui';

type Tab = 'users' | 'settings' | 'holidays' | 'sections' | 'numbers';
interface U { id: string; username: string; full_name: string; position: string; role: Role; section_code: string | null; active: boolean; must_change_password: boolean; last_login_at: string | null; }

function TempPassword({ who, pw, onClose }: { who: string; pw: string; onClose: () => void }) {
  return (
    <Modal title="Temporary password" onClose={onClose} footer={<button className={BTN_P} onClick={onClose}>Done</button>}>
      <p className={`text-sm ${INK}`}>Give this to <b>{who}</b> in person. It is shown only once; they must change it at first sign-in.</p>
      <p className="font-mono text-lg tracking-wide rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-2 select-all">{pw}</p>
    </Modal>
  );
}

function Users() {
  const { toast, ref } = useSession();
  const { data, reload } = useApi<U[]>('/users');
  const sections = (ref?.sections ?? []).filter(s => s.active);
  const [form, setForm] = useState<{ username: string; full_name: string; position: string; role: Role; section_code: string } | null>(null);
  const [temp, setTemp] = useState<{ who: string; pw: string } | null>(null);
  const [err, setErr] = useState('');
  const create = async () => {
    try { const r = await api<{ temporaryPassword: string }>('POST', '/users', form); setTemp({ who: form!.full_name, pw: r.temporaryPassword }); setForm(null); reload(); }
    catch (e) { setErr((e as Error).message); }
  };
  const update = async (u: U, patch: Partial<U>) => { try { await api('PATCH', `/users/${u.id}`, { full_name: u.full_name, role: u.role, section_code: u.section_code ?? '', ...patch }); toast('User updated'); reload(); } catch (e) { toast((e as Error).message, 'error'); } };
  const reset = async (u: U) => { try { const r = await api<{ temporaryPassword: string }>('POST', `/users/${u.id}/reset-password`); setTemp({ who: u.full_name, pw: r.temporaryPassword }); reload(); } catch (e) { toast((e as Error).message, 'error'); } };
  return (
    <Card title="Users" action={<button className={BTN_XS} onClick={() => { setErr(''); setForm({ username: '', full_name: '', position: '', role: 'hrmo', section_code: '' }); }}><UserPlus className="w-3 h-3" />Add user</button>}>
      {!data ? <Empty>Loading…</Empty> : (
        <Table head={<><TH>Name</TH><TH>Username</TH><TH>Role</TH><TH>Section</TH><TH className="hidden md:table-cell">Last sign-in</TH><TH>Status</TH><TH /></>}>
          {data.map(u => (
            <tr key={u.id}>
              <TD><div className={`text-sm ${INK}`}>{u.full_name}</div><div className={`text-xs ${MUTED}`}>{u.position}</div></TD>
              <TD className="font-mono text-xs">{u.username}</TD>
              <TD><select aria-label={`Role of ${u.full_name}`} className={`${INPUT} !py-1 !text-xs !w-auto`} value={u.role} onChange={e => update(u, { role: e.target.value as Role })}>
                {(Object.keys(ROLE_LABEL) as Role[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></TD>
              <TD><select aria-label={`Section of ${u.full_name}`} className={`${INPUT} !py-1 !text-xs !w-auto`} value={u.section_code ?? ''} onChange={e => update(u, { section_code: e.target.value || null })}>
                <option value="">—</option>{sections.map(s => <option key={s.code} value={s.code}>{s.code}</option>)}</select></TD>
              <TD className={`hidden md:table-cell text-xs ${MUTED}`}>{u.last_login_at ? fmtTs(u.last_login_at) : 'never'}</TD>
              <TD>{u.active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}{u.must_change_password && u.active && <Badge tone="amber" className="ml-1">Temp. password</Badge>}</TD>
              <TD className="whitespace-nowrap space-x-1">
                <button className={BTN_XS} onClick={() => reset(u)}><KeyRound className="w-3 h-3" />Reset password</button>
                <button className={BTN_XS} onClick={() => update(u, { active: !u.active })}>{u.active ? 'Deactivate' : 'Activate'}</button>
              </TD>
            </tr>
          ))}
        </Table>
      )}
      <p className={`px-4 py-3 text-xs ${MUTED}`}>Accounts are never deleted; deactivate people who leave. Project leads use the “Project Lead” role and only see their own projects. Section heads and QMS focal persons use “Section head / focal person” with their section: they see only their section’s QMS items and projects they lead.</p>
      {form && (
        <Modal title="Add user" onClose={() => setForm(null)} footer={<><button className={BTN_S} onClick={() => setForm(null)}>Cancel</button><button className={BTN_P} onClick={create}><UserPlus className="w-4 h-4" />Create</button></>}>
          <Field label="Full name" required><input className={inputCls()} value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} /></Field>
          <Field label="Position"><input className={inputCls()} value={form.position} onChange={e => setForm({ ...form, position: e.target.value })} /></Field>
          <Field label="Username" required hint="Letters, numbers, dot or dash, e.g. jdelacruz"><input className={inputCls()} value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Role" required><select className={inputCls()} value={form.role} onChange={e => setForm({ ...form, role: e.target.value as Role })}>
            {(Object.keys(ROLE_LABEL) as Role[]).map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
          <Field label="Section" required={form.role === 'owner'} hint="Needed for section heads and focal persons (their QMS items follow the section)."><select className={inputCls()} value={form.section_code} onChange={e => setForm({ ...form, section_code: e.target.value })}>
            <option value="">—</option>{sections.map(s => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}</select></Field>
          {err && <p className="text-sm text-rose-700 dark:text-rose-400">{err}</p>}
        </Modal>
      )}
      {temp && <TempPassword who={temp.who} pw={temp.pw} onClose={() => setTemp(null)} />}
    </Card>
  );
}

function Settings() {
  const { ref, reloadRef, toast } = useSession();
  const [vals, setVals] = useState<Record<string, string>>({});
  if (!ref) return null;
  const save = async (key: string) => {
    try { await api('PUT', `/settings/settings/${encodeURIComponent(key)}`, { value: vals[key] }); toast('Saved — applies to new deadlines'); await reloadRef(); setVals(v => { const n = { ...v }; delete n[key]; return n; }); }
    catch (e) { toast((e as Error).message, 'error'); }
  };
  return (
    <Card title="Deadlines and lists">
      <Table head={<><TH>Setting</TH><TH>Value</TH><TH /></>}>
        {ref.settings.map(s => (
          <tr key={s.key}>
            <TD><div className={`text-sm ${INK}`}>{s.description || s.key}</div><div className={`text-[11px] font-mono ${MUTED}`}>{s.key}</div></TD>
            <TD className="w-[45%]"><input className={`${INPUT} !py-1.5`} value={vals[s.key] ?? s.value} onChange={e => setVals({ ...vals, [s.key]: e.target.value })} aria-label={s.key} /></TD>
            <TD>{vals[s.key] != null && vals[s.key] !== s.value && <button className={BTN_XS} onClick={() => save(s.key)}><Save className="w-3 h-3" />Save</button>}</TD>
          </tr>
        ))}
      </Table>
      <p className={`px-4 py-3 text-xs ${MUTED}`}>Working-day values are counted after the clock-start date, skipping weekends and the holidays listed. Changes apply to deadlines computed from now on.</p>
    </Card>
  );
}

function Holidays() {
  const { ref, reloadRef, toast } = useSession();
  const [h, setH] = useState({ day: '', name: '' });
  if (!ref) return null;
  const add = async () => { try { await api('POST', '/settings/holidays', h); setH({ day: '', name: '' }); toast('Holiday saved'); reloadRef(); } catch (e) { toast((e as Error).message, 'error'); } };
  const del = async (day: string) => { try { await api('DELETE', `/settings/holidays/${day}`); toast('Holiday removed'); reloadRef(); } catch (e) { toast((e as Error).message, 'error'); } };
  return (
    <Card title="Holidays (non-working days)">
      <div className="px-4 py-3 text-sm rounded-none bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">Add every regular and special non-working day from the official proclamation for the year, including local holidays. Deadlines skip these dates.</div>
      <form className="flex flex-wrap gap-2 p-3" onSubmit={e => { e.preventDefault(); add(); }}>
        <input type="date" className={`${INPUT} !w-auto`} value={h.day} onChange={e => setH({ ...h, day: e.target.value })} aria-label="Date" />
        <input className={`${INPUT} flex-1 min-w-[200px]`} placeholder="Name (e.g. Palawan Day)" value={h.name} onChange={e => setH({ ...h, name: e.target.value })} aria-label="Holiday name" />
        <button className={BTN_S} disabled={!h.day || !h.name.trim()}><Plus className="w-4 h-4" />Add</button>
      </form>
      <Table head={<><TH>Date</TH><TH>Holiday</TH><TH /></>}>
        {ref.holidays.map(x => <tr key={x.day}><TD className="text-sm whitespace-nowrap">{fmtDate(x.day)}</TD><TD className={`text-sm ${INK}`}>{x.name}</TD><TD><button className={BTN_XS} onClick={() => del(x.day)}>Remove</button></TD></tr>)}
      </Table>
    </Card>
  );
}

function Sections() {
  const { ref, reloadRef, toast } = useSession();
  const [s, setS] = useState({ code: '', name: '' });
  if (!ref) return null;
  const add = async () => { try { await api('POST', '/settings/sections', s); setS({ code: '', name: '' }); toast('Office saved'); reloadRef(); } catch (e) { toast((e as Error).message, 'error'); } };
  const toggle = async (code: string, active: boolean) => { try { await api('PATCH', `/settings/sections/${code}`, { active }); reloadRef(); } catch (e) { toast((e as Error).message, 'error'); } };
  return (
    <Card title="Offices / sections">
      <form className="flex flex-wrap gap-2 p-3" onSubmit={e => { e.preventDefault(); add(); }}>
        <input className={`${INPUT} !w-28`} placeholder="Code" value={s.code} onChange={e => setS({ ...s, code: e.target.value })} aria-label="Code" />
        <input className={`${INPUT} flex-1 min-w-[200px]`} placeholder="Name" value={s.name} onChange={e => setS({ ...s, name: e.target.value })} aria-label="Name" />
        <button className={BTN_S} disabled={!s.code.trim() || !s.name.trim()}><Plus className="w-4 h-4" />Add / rename</button>
      </form>
      <Table head={<><TH>Code</TH><TH>Name</TH><TH>Status</TH><TH /></>}>
        {ref.sections.map(x => <tr key={x.code}><TD className="font-mono text-xs">{x.code}</TD><TD className={`text-sm ${INK}`}>{x.name}</TD>
          <TD>{x.active ? <Badge tone="green">In use</Badge> : <Badge>Hidden</Badge>}</TD><TD><button className={BTN_XS} onClick={() => toggle(x.code, !x.active)}>{x.active ? 'Hide' : 'Show'}</button></TD></tr>)}
      </Table>
    </Card>
  );
}

function Numbers() {
  const { toast, ref } = useSession();
  const { data, reload } = useApi<{ series: string; year: number; last_value: number }[]>('/settings/sequences');
  const [f, setF] = useState({ series: 'END', year: Number(ref?.today.slice(0, 4) ?? 2027), last_value: 0 });
  const save = async () => { try { await api('PUT', '/settings/sequences', f); toast('Counter updated'); reload(); } catch (e) { toast((e as Error).message, 'error'); } };
  const label: Record<string, string> = { IN: 'Incoming (BDH-IN)', OUT: 'Outgoing (BDH-OUT)', INT: 'Internal (BDH-INT)', END: 'Endorsement (C-YYYY)', PRJ: 'Projects (PRJ)', ACT: 'QMS SIR and actions (ACT)' };
  return (
    <Card title="Number series">
      <div className={`px-4 py-3 text-sm ${MUTED}`}>Use this once, before go-live, to continue a series from the old tracker (e.g. set the Endorsement counter to the last C-number already issued). Counters can only move forward — numbers are never reused.</div>
      <div className="flex flex-wrap items-end gap-2 px-4 pb-3">
        <Field label="Series"><select className={inputCls()} value={f.series} onChange={e => setF({ ...f, series: e.target.value })}>{Object.entries(label).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Year"><input type="number" className={`${inputCls()} !w-24`} value={f.year} onChange={e => setF({ ...f, year: Number(e.target.value) })} /></Field>
        <Field label="Last number already issued"><input type="number" min={0} className={`${inputCls()} !w-36`} value={f.last_value} onChange={e => setF({ ...f, last_value: Number(e.target.value) })} /></Field>
        <button className={BTN_P} onClick={save}><Save className="w-4 h-4" />Set</button>
      </div>
      <Table head={<><TH>Series</TH><TH>Year</TH><TH>Last issued</TH><TH>Next number</TH></>}>
        {(data ?? []).map(s => <tr key={s.series + s.year}><TD className="text-sm">{label[s.series] ?? s.series}</TD><TD className="text-sm">{s.year}</TD><TD className="font-mono text-sm">{s.last_value}</TD><TD className="font-mono text-sm">{s.last_value + 1}</TD></tr>)}
      </Table>
    </Card>
  );
}

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('users');
  return (
    <>
      <PageHeader title="Administration" sub="Accounts, deadline rules, holidays, offices and number series. Every change is audited." />
      <div className="mb-4"><Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { id: 'users', label: 'Users' }, { id: 'settings', label: 'Deadlines & lists' }, { id: 'holidays', label: 'Holidays' },
        { id: 'sections', label: 'Offices' }, { id: 'numbers', label: 'Number series' }]} /></div>
      {tab === 'users' && <Users />}
      {tab === 'settings' && <Settings />}
      {tab === 'holidays' && <Holidays />}
      {tab === 'sections' && <Sections />}
      {tab === 'numbers' && <Numbers />}
    </>
  );
}
