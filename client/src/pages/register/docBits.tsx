// Small display pieces for documents.
import { Lock } from 'lucide-react';
import { Badge, type Tone } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import type { Doc, DocStatus } from '../../lib/types';
import { MUTED } from '../../lib/ui';

export const STATUS_TONE: Record<DocStatus, Tone> = {
  Received: 'blue', 'In Progress': 'blue', 'For Signature': 'amber', 'For Release': 'amber', Released: 'green', Returned: 'rose', Closed: 'gray', Void: 'gray'
};

export function DocFlags({ d }: { d: Doc }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={STATUS_TONE[d.status]}>{d.status}</Badge>
      {d.overdue && <Badge tone="rose">Overdue</Badge>}
      {!d.overdue && d.due_soon && <Badge tone="amber">Due soon</Badge>}
      {d.ack_overdue && <Badge tone="rose">Ack. overdue</Badge>}
      {d.confidential && <Badge tone="gray"><Lock className="w-3 h-3" />Conf.</Badge>}
    </span>
  );
}

export function DeadlineCell({ d }: { d: Doc }) {
  if (!d.deadline) return <span className={`text-xs ${MUTED}`}>{d.transaction_type === 'Complaint' ? 'RACCS' : '—'}</span>;
  return (
    <span className={`text-xs whitespace-nowrap ${d.overdue ? 'text-rose-700 dark:text-rose-400 font-medium' : MUTED}`}>
      {fmtDate(d.deadline)}
      {d.is_open && d.wd_left != null && <span className="block">{d.wd_left < 0 ? `${-d.wd_left} wd overdue` : d.wd_left === 0 ? 'due today' : `${d.wd_left} wd left`}</span>}
      {!d.is_open && d.met_deadline != null && <span className="block">{d.met_deadline ? 'met' : 'late'}</span>}
    </span>
  );
}
