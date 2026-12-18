'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { opsKeys, REPORT_PERIOD_LABELS } from '@/lib/ops';

/** 分校要回報的數據。 */
export default function BranchReportsPage() {
  const tasks = useQuery({
    queryKey: opsKeys.branchReports,
    queryFn: async () => unwrap(await api.GET('/report-submissions')),
  });
  return (
    <>
      <PageHeader title="數據回報" description="區主任設定的回報，每期填寫一次；填錯可以再修改。" />
      <DataTable
        aria-label="要回報的數據"
        rows={tasks.data}
        rowKey={(t) => t.form.id}
        loading={tasks.isPending}
        error={tasks.error}
        empty="目前沒有需要回報的數據"
        columns={[
          {
            header: '名稱',
            cell: (t) => (
              <Link href={`/reports/${t.form.id}`} className="font-medium hover:underline">
                {t.form.name}
              </Link>
            ),
          },
          { header: '週期', cell: (t) => REPORT_PERIOD_LABELS[t.form.period] },
          { header: '本期', cell: (t) => `${formatDate(t.form.currentPeriodStart)} 起` },
          {
            header: '狀態',
            cell: (t) =>
              t.submitted ? (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-800"
                >
                  本期已回報
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
                  本期未回報
                </Badge>
              ),
          },
          {
            header: '未回報的期別',
            cell: (t) => {
              const older = t.missingPeriods.filter((p) => p !== t.form.currentPeriodStart);
              return older.length ? (
                <span className="text-sm text-red-700">{older.map(formatDate).join('、')}</span>
              ) : (
                '—'
              );
            },
          },
        ]}
      />
    </>
  );
}
