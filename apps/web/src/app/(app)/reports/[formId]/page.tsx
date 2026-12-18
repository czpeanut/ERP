'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { OptionSelect } from '@/components/common/entity-selects';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDate, formatDateTime } from '@/lib/format';
import { diffText, opsKeys } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 分校填寫某一期的數據，旁邊顯示上一期與去年同期。 */
export default function BranchReportPage() {
  const { formId } = useParams<{ formId: string }>();
  const params = useSearchParams();
  const [periodStart, setPeriodStart] = useState(params.get('periodStart') ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const query = periodStart ? { periodStart } : {};
  const key = [...opsKeys.branchReports, formId, periodStart];
  const report = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(
        await api.GET('/report-submissions/{formId}', { params: { path: { formId }, query } }),
      ),
  });
  useEffect(() => {
    if (report.data) {
      setValues(
        Object.fromEntries(
          report.data.values.map((v) => [v.itemId, v.value === null ? '' : String(v.value)]),
        ),
      );
    }
  }, [report.data]);
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/report-submissions/{formId}', {
          params: { path: { formId } },
          body: {
            periodStart: report.data!.periodStart,
            values: Object.entries(values)
              .filter(([, v]) => v.trim() !== '')
              .map(([itemId, v]) => ({ itemId, value: Number(v) })),
          },
        }),
      ),
    invalidate: [opsKeys.branchReports],
    successMessage: '已回報',
  });

  if (report.isPending) return <PageLoading />;
  if (report.error) return <ErrorAlert error={report.error} />;
  const r = report.data;
  const complete = r.form.items.every((i) => /^-?\d+$/.test(values[i.id] ?? ''));

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link href="/reports">
          <ArrowLeft className="size-4" />
          數據回報
        </Link>
      </Button>
      <PageHeader
        title={r.form.name}
        description={
          r.submittedAt
            ? `已於 ${formatDateTime(r.submittedAt)} 回報，可以再修改。`
            : '這一期還沒有回報。'
        }
      />
      <div className="mb-4 w-56">
        <OptionSelect
          aria-label="期別"
          value={r.periodStart}
          onChange={setPeriodStart}
          options={r.recentPeriods.map((p) => ({ id: p, label: `${formatDate(p)} 起` }))}
        />
      </div>
      <form
        className="max-w-2xl space-y-3 rounded-md border bg-background p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (complete) save.mutate();
        }}
      >
        <p className="text-sm text-muted-foreground">
          {formatDate(r.periodStart)}～{formatDate(r.periodEnd)}
        </p>
        {r.form.items.map((item, idx) => {
          const v = r.values[idx]!;
          const typed =
            values[item.id] === '' || values[item.id] === undefined
              ? null
              : Number(values[item.id]);
          return (
            <div key={item.id} className="grid grid-cols-[10rem_8rem_1fr] items-center gap-3">
              <Label htmlFor={`v-${item.id}`}>
                {item.label}
                {item.unit && <span className="text-muted-foreground">（{item.unit}）</span>}
              </Label>
              <Input
                id={`v-${item.id}`}
                type="number"
                inputMode="numeric"
                required
                value={values[item.id] ?? ''}
                onChange={(e) => setValues({ ...values, [item.id]: e.target.value })}
              />
              <p className="text-xs text-muted-foreground tabular-nums">
                上期 {v.previous ?? '—'}
                {diffText(typed, v.previous) && `（${diffText(typed, v.previous)}）`}・去年同期{' '}
                {v.lastYear ?? '—'}
                {diffText(typed, v.lastYear) && `（${diffText(typed, v.lastYear)}）`}
              </p>
            </div>
          );
        })}
        <div className="flex justify-end">
          <Button type="submit" disabled={!complete || save.isPending}>
            {save.isPending ? '儲存中…' : r.submittedAt ? '更新回報' : '送出回報'}
          </Button>
        </div>
      </form>
    </>
  );
}
