import { diffText } from '@/lib/ops';
import { cn } from '@/lib/utils';

/** 數據卡片：數值與去年同期的差異。 */
export function StatTile({
  label,
  value,
  lastYear,
}: {
  label: string;
  value: number;
  lastYear: number | null;
}) {
  const diff = diffText(value, lastYear);
  return (
    <div className="rounded-md border bg-background p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p
        className={cn(
          'text-xs tabular-nums',
          lastYear === null || value === lastYear
            ? 'text-muted-foreground'
            : value > lastYear
              ? 'text-emerald-700'
              : 'text-red-700',
        )}
      >
        {lastYear === null ? '去年同月沒有資料' : `去年同月 ${lastYear}（${diff}）`}
      </p>
    </div>
  );
}
