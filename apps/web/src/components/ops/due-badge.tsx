import { Badge } from '@/components/ui/badge';
import { dueState } from '@/lib/ops';
import { cn } from '@/lib/utils';

const STYLE = {
  done: ['border-emerald-200 bg-emerald-50 text-emerald-800', '已繳交'],
  overdue: ['border-red-200 bg-red-50 text-red-800', '已逾期'],
  soon: ['border-amber-200 bg-amber-50 text-amber-800', '兩週內到期'],
  later: ['border-slate-200 bg-slate-50 text-slate-600', '未繳交'],
} as const;

export function DueBadge({ dueAt, submittedAt }: { dueAt: string; submittedAt: string | null }) {
  const [cls, label] = STYLE[dueState(dueAt, submittedAt)];
  return (
    <Badge variant="outline" className={cn(cls)}>
      {label}
    </Badge>
  );
}
