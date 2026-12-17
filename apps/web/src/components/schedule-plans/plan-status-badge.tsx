import { Badge } from '@/components/ui/badge';
import { PLAN_STATUS_LABELS, type SchedulePlanStatus } from '@/lib/schedule-plans';
import { cn } from '@/lib/utils';

const TONE: Record<SchedulePlanStatus, string> = {
  DRAFTING: 'border-sky-200 bg-sky-50 text-sky-800',
  BRANCH_REVIEW: 'border-amber-200 bg-amber-50 text-amber-800',
  TEAM_REVIEW: 'border-violet-200 bg-violet-50 text-violet-800',
  FINALIZED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};

export function PlanStatusBadge({ status }: { status: SchedulePlanStatus }) {
  return (
    <Badge variant="outline" className={cn(TONE[status])}>
      {PLAN_STATUS_LABELS[status]}
    </Badge>
  );
}

/** 校稿流程的進度：排課中 → 班部校稿 → 團隊校稿 → 定稿 */
export function PlanStepper({ status }: { status: SchedulePlanStatus }) {
  const steps: SchedulePlanStatus[] = ['DRAFTING', 'BRANCH_REVIEW', 'TEAM_REVIEW', 'FINALIZED'];
  const current = steps.indexOf(status);
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="校稿進度">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span
            aria-current={i === current ? 'step' : undefined}
            className={cn(
              'rounded-full border px-3 py-1',
              i < current && 'border-emerald-200 bg-emerald-50 text-emerald-800',
              i === current && 'border-primary bg-primary text-primary-foreground',
              i > current && 'text-muted-foreground',
            )}
          >
            {PLAN_STATUS_LABELS[s]}
          </span>
          {i < steps.length - 1 && <span className="text-muted-foreground">→</span>}
        </li>
      ))}
    </ol>
  );
}
