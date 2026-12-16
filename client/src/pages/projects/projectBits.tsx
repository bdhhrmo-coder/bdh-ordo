import { Badge, type Tone } from '../../components/ui';
import type { Health, ProjectStatus } from '../../lib/types';

export const HEALTH_TONE: Record<Health, Tone> = { 'On Track': 'green', 'At Risk': 'amber', Delayed: 'rose', 'Not Updated': 'amber', '—': 'gray' };
export const PSTATUS_TONE: Record<ProjectStatus, Tone> = { Approved: 'brand', Ongoing: 'blue', 'On Hold': 'gray', Completed: 'green', Closed: 'green', Cancelled: 'gray' };
export const HealthBadge = ({ h }: { h: Health }) => h === '—' ? <span className="text-xs text-slate-500">—</span> : <Badge tone={HEALTH_TONE[h]}>{h}</Badge>;
