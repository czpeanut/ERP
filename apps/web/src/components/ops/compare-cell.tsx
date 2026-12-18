import { diffText } from '@/lib/ops';
import { cn } from '@/lib/utils';

/** 數值與上一期、去年同期的比較。 */
export function CompareCell({
  value,
  previous,
  lastYear,
  unit,
}: {
  value: number | null;
  previous: number | null;
  lastYear: number | null;
  unit?: string | null;
}) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const vsPrev = diffText(value, previous);
  const vsLy = diffText(value, lastYear);
  return (
    <div className="text-right">
      <span className="font-medium tabular-nums">
        {value}
        {unit && <span className="ml-0.5 text-xs text-muted-foreground">{unit}</span>}
      </span>
      <div className="space-x-2 text-[11px] tabular-nums">
        {vsPrev && <span className={tone(value, previous)}>上期 {vsPrev}</span>}
        {vsLy && <span className={tone(value, lastYear)}>去年 {vsLy}</span>}
      </div>
    </div>
  );
}

function tone(value: number, base: number | null) {
  return cn(
    base === null || value === base
      ? 'text-muted-foreground'
      : value > base
        ? 'text-emerald-700'
        : 'text-red-700',
  );
}
