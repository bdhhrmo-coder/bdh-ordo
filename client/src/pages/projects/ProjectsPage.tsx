import { FolderPlus, Search } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Card, ControlNo, Empty, PageHeader, Person, ProgressBar, Row, TD, TH, Table } from '../../components/ui';
import { useApi } from '../../lib/api';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import type { Project } from '../../lib/types';
import { BTN_P, INK, INPUT, MUTED, ROW, SURF } from '../../lib/ui';
import { HealthBadge, PSTATUS_TONE } from './projectBits';

const FLAGS: Record<string, { label: string; test: (p: Project) => boolean }> = {
  active: { label: 'Active', test: p => ['Approved', 'Ongoing', 'On Hold'].includes(p.status) },
  notupdated: { label: 'Not updated', test: p => p.health === 'Not Updated' },
  atrisk: { label: 'At risk', test: p => p.health === 'At Risk' },
  delayed: { label: 'Delayed', test: p => p.health === 'Delayed' },
  risk: { label: 'At risk or delayed', test: p => p.health === 'At Risk' || p.health === 'Delayed' },
  done: { label: 'Completed / closed', test: p => ['Completed', 'Closed'].includes(p.status) }
};

export default function ProjectsPage({ onNew }: { onNew: () => void }) {
  const { is } = useSession();
  const { data, loading, error } = useApi<Project[]>('/projects');
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(params.entries());
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p, { replace: true }); };
  const rows = useMemo(() => (data ?? []).filter(p => (!f.flag || FLAGS[f.flag]?.test(p)) &&
    (!f.q || `${p.code} ${p.title} ${p.lead_name ?? ''} ${p.category}`.toLowerCase().includes(f.q.toLowerCase()))), [data, f.flag, f.q]);

  return (
    <>
      <PageHeader title={is('lead', 'owner') ? 'My projects' : 'Projects'} sub={loading ? 'Loading…' : `${rows.length} project${rows.length === 1 ? '' : 's'}`}
        actions={is('admin', 'hrmo') && <button className={BTN_P} onClick={onNew}><FolderPlus className="w-4 h-4" />New project</button>} />
      <div className={`${SURF} rounded-lg p-3 mb-4 grid sm:grid-cols-[1fr_auto] gap-2`}>
        <div className="relative"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={f.q ?? ''} onChange={e => set('q', e.target.value)} placeholder="Code, title, lead…" className={`${INPUT} pl-9 !py-1.5`} aria-label="Search projects" /></div>
        <select value={f.flag ?? ''} onChange={e => set('flag', e.target.value)} className={`${INPUT} !py-1.5`} aria-label="Quick filter">
          <option value="">All projects</option>{Object.entries(FLAGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      </div>
      <Card>
        {error ? <Empty>{error}</Empty> : !rows.length ? <Empty>{loading ? 'Loading…' : is('lead', 'owner') ? 'No projects are assigned to you yet.' : 'No projects yet.'}</Empty> : (
          <Table head={<><TH>Project</TH><TH className="hidden md:table-cell">Lead</TH><TH className="hidden lg:table-cell">Next milestone</TH><TH className="hidden md:table-cell">Target</TH><TH>Status</TH><TH>Health</TH><TH className="hidden sm:table-cell">Last update</TH><TH>Progress</TH></>}>
            {rows.map(p => (
              <Row key={p.id} id={p.id} className={ROW}>
                <TD className="min-w-[220px]"><Link to={`/projects/${p.id}`} className="block group"><ControlNo>{p.code}</ControlNo><div className={`font-medium group-hover:underline ${INK}`}>{p.title}</div><div className={`text-xs ${MUTED}`}>{p.category}{p.owner_section ? ` · ${p.owner_section}` : ''}</div></Link></TD>
                <TD className="hidden md:table-cell"><Person name={p.lead_name} /></TD>
                <TD className={`hidden lg:table-cell text-xs ${MUTED}`}>{p.next_milestone ? <>{p.next_milestone.name}<div>{fmtDate(p.next_milestone.target_date)}</div></> : '—'}</TD>
                <TD className={`hidden md:table-cell text-xs whitespace-nowrap ${MUTED}`}>{fmtDate(p.target_date)}</TD>
                <TD><Badge tone={PSTATUS_TONE[p.status]}>{p.status}</Badge></TD>
                <TD><HealthBadge h={p.health} /></TD>
                <TD className={`hidden sm:table-cell text-xs whitespace-nowrap ${p.health === 'Not Updated' ? 'text-amber-700 dark:text-amber-300 font-medium' : MUTED}`}>{p.last_update_at ? `${p.days_since_update}d ago` : 'never'}</TD>
                <TD className="w-36"><ProgressBar value={p.progress} tone={p.health === 'Delayed' ? 'rose' : p.progress === 100 ? 'green' : 'brand'} /></TD>
              </Row>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
