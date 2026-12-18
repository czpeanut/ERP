'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { defaultMonth, MonthSelect } from '@/components/ops/month-select';
import { StatTile } from '@/components/ops/stat-tile';
import { Badge } from '@/components/ui/badge';
import { monthLabel } from '@/lib/ops';
import { useTeam } from '@/lib/team/team-provider';

/** 團隊月報：團隊與每位講師的數據，與去年同月比較；最近 12 個月趨勢。 */
export default function TeamMonthlyReportsPage() {
  const { current, teamHeader } = useTeam();
  const [month, setMonth] = useState(defaultMonth());
  const data = useQuery({
    queryKey: ['team', current.id, 'monthly', month],
    queryFn: async () =>
      unwrap(
        await api.GET('/team/monthly-reports', {
          params: { header: teamHeader, query: { month } },
        }),
      ),
  });
  const trend = useQuery({
    queryKey: ['team', current.id, 'monthly-trend', month],
    queryFn: async () =>
      unwrap(
        await api.GET('/team/monthly-reports/trend', {
          params: { header: teamHeader, query: { to: month } },
        }),
      ),
  });
  const d = data.data;
  const reported = d?.rows.filter((r) => r.report).length ?? 0;
  const maxStudents = Math.max(1, ...(trend.data ?? []).map((t) => t.students));

  return (
    <>
      <PageHeader title="團隊月報" description="講師每月繳交在籍、試聽、留班人數。" />
      <div className="mb-4 flex items-center gap-3">
        <MonthSelect value={month} onChange={setMonth} />
        {d && (
          <span className="text-sm text-muted-foreground">
            {reported} / {d.rows.length} 位講師已繳交
          </span>
        )}
      </div>
      {d && (
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <StatTile
            label="在籍人數"
            value={d.totals.students}
            lastYear={d.lastYearTotals?.students ?? null}
          />
          <StatTile
            label="試聽人數"
            value={d.totals.trials}
            lastYear={d.lastYearTotals?.trials ?? null}
          />
          <StatTile
            label="留班人數"
            value={d.totals.retained}
            lastYear={d.lastYearTotals?.retained ?? null}
          />
        </div>
      )}
      <DataTable
        aria-label="講師月報"
        rows={d?.rows}
        rowKey={(r) => r.teacherId}
        loading={data.isPending}
        error={data.error}
        empty="團隊還沒有講師"
        columns={[
          { header: '講師', cell: (r) => r.teacherName },
          {
            header: '狀態',
            cell: (r) =>
              r.report ? (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-800"
                >
                  已繳交
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
                  未繳交
                </Badge>
              ),
          },
          { header: '在籍', align: 'right', cell: (r) => r.report?.students ?? '—' },
          { header: '試聽', align: 'right', cell: (r) => r.report?.trials ?? '—' },
          { header: '留班', align: 'right', cell: (r) => r.report?.retained ?? '—' },
          {
            header: '去年同月在籍',
            align: 'right',
            cell: (r) => r.lastYear?.students ?? '—',
          },
          { header: '備註', cell: (r) => r.report?.note ?? '' },
        ]}
      />

      <h2 className="mt-8 mb-3 text-lg font-semibold">最近 12 個月</h2>
      <DataTable
        aria-label="最近 12 個月"
        rows={trend.data ? [...trend.data].reverse() : undefined}
        rowKey={(t) => t.month}
        loading={trend.isPending}
        error={trend.error}
        columns={[
          { header: '月份', cell: (t) => monthLabel(t.month) },
          {
            header: '在籍人數',
            cell: (t) => (
              <div className="flex items-center gap-2">
                <div
                  className="h-2 rounded bg-sky-600"
                  style={{ width: `${(t.students / maxStudents) * 160}px` }}
                  aria-hidden
                />
                <span className="tabular-nums">{t.students}</span>
              </div>
            ),
          },
          { header: '試聽', align: 'right', cell: (t) => t.trials },
          { header: '留班', align: 'right', cell: (t) => t.retained },
          { header: '繳交人數', align: 'right', cell: (t) => t.reporters },
        ]}
      />
    </>
  );
}
