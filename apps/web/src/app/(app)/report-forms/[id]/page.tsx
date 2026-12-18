'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BellRing } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { CompareCell } from '@/components/ops/compare-cell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatDateTime } from '@/lib/format';
import { opsKeys } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 各分校某一期的回報，與上一期、去年同期比較。 */
export default function ReportOverviewPage() {
  const { id } = useParams<{ id: string }>();
  const [periodStart, setPeriodStart] = useState<string>('');
  const query = periodStart ? { periodStart } : {};
  const overview = useQuery({
    queryKey: [...opsKeys.reportForm(id), periodStart],
    queryFn: async () =>
      unwrap(await api.GET('/report-forms/{id}/overview', { params: { path: { id }, query } })),
  });
  const remind = useApiMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/report-forms/{id}/remind', { params: { path: { id }, query } })),
    successMessage: (r) => (r.branches ? `已通知 ${r.branches} 間分校` : '所有分校都已回報'),
  });

  if (overview.isPending) return <PageLoading />;
  if (overview.error) return <ErrorAlert error={overview.error} />;
  const o = overview.data;
  const missing = o.rows.filter((r) => !r.submittedAt).length;

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link href="/report-forms">
          <ArrowLeft className="size-4" />
          數據回報
        </Link>
      </Button>
      <PageHeader
        title={o.form.name}
        description={`${formatDate(o.periodStart)}～${formatDate(o.periodEnd)}・比較上一期（${formatDate(o.previousPeriodStart)} 起）與去年同期（${formatDate(o.lastYearPeriodStart)} 起）`}
        actions={
          <Button
            variant="outline"
            onClick={() => remind.mutate()}
            disabled={missing === 0 || remind.isPending}
          >
            <BellRing className="size-4" />
            通知未回報的分校（{missing}）
          </Button>
        }
      />
      <div className="mb-4 w-56">
        <OptionSelect
          aria-label="期別"
          value={o.periodStart}
          onChange={setPeriodStart}
          options={o.recentPeriods.map((p) => ({ id: p, label: `${formatDate(p)} 起` }))}
        />
      </div>
      <DataTable
        aria-label="各分校回報"
        rows={[
          ...o.rows,
          { branchId: 'total', branchName: '合計', submittedAt: 'total', values: o.totals },
        ]}
        rowKey={(r) => r.branchId}
        columns={[
          {
            header: '分校',
            cell: (r) => (
              <span className={r.branchId === 'total' ? 'font-semibold' : undefined}>
                {r.branchName}
              </span>
            ),
          },
          {
            header: '狀態',
            cell: (r) =>
              r.branchId === 'total' ? null : r.submittedAt ? (
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(r.submittedAt)}
                </span>
              ) : (
                <Badge variant="outline" className="border-red-200 bg-red-50 text-red-800">
                  未回報
                </Badge>
              ),
          },
          ...o.form.items.map((item, idx) => ({
            header: item.label,
            align: 'right' as const,
            cell: (r: (typeof o.rows)[number]) => {
              const v = r.values[idx]!;
              return (
                <CompareCell
                  value={v.value}
                  previous={v.previous}
                  lastYear={v.lastYear}
                  unit={item.unit}
                />
              );
            },
          })),
        ]}
      />
    </>
  );
}
