'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { PageHeader } from '@/components/common/page-header';
import { defaultMonth, MonthSelect } from '@/components/ops/month-select';
import { Badge } from '@/components/ui/badge';
import { diffText, monthLabel } from '@/lib/ops';
import { SCHOOL_LEVEL_LABELS, useRegions } from '@/lib/organization';

const Behind = () => (
  <Badge variant="outline" className="border-red-200 bg-red-50 text-red-800">
    落後去年
  </Badge>
);

/** 數據統整（總部）：依區域、學制看團隊與講師數據，標示落後去年同月，講師依在籍人數排名。 */
export default function MonthlyStatsPage() {
  const [month, setMonth] = useState(defaultMonth());
  const [regionId, setRegionId] = useState('');
  const [schoolLevel, setSchoolLevel] = useState('');
  const regions = useRegions();
  const query = {
    month,
    ...(regionId ? { regionId } : {}),
    ...(schoolLevel ? { schoolLevel: schoolLevel as 'JUNIOR' | 'SENIOR' } : {}),
  };
  const stats = useQuery({
    queryKey: ['monthly-stats', query],
    queryFn: async () => unwrap(await api.GET('/monthly-report-stats', { params: { query } })),
  });

  return (
    <>
      <PageHeader
        title="數據統整"
        description={`${monthLabel(month)}的團隊月報，與去年同月比較。`}
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <MonthSelect value={month} onChange={setMonth} />
        <OptionSelect
          aria-label="區域"
          className="w-40"
          value={regionId}
          onChange={setRegionId}
          allowNone
          noneLabel="全部區域"
          options={(regions.data ?? []).map((r) => ({ id: r.id, label: r.name }))}
        />
        <OptionSelect
          aria-label="學制"
          className="w-32"
          value={schoolLevel}
          onChange={setSchoolLevel}
          allowNone
          noneLabel="全部學制"
          options={(['JUNIOR', 'SENIOR'] as const).map((l) => ({
            id: l,
            label: SCHOOL_LEVEL_LABELS[l],
          }))}
        />
      </div>
      <h2 className="mb-3 text-lg font-semibold">團隊</h2>
      <DataTable
        aria-label="團隊數據"
        rows={stats.data?.teams}
        rowKey={(t) => t.teamId}
        loading={stats.isPending}
        error={stats.error}
        empty="沒有符合條件的團隊"
        columns={[
          { header: '團隊', cell: (t) => t.teamName },
          { header: '繳交', align: 'right', cell: (t) => `${t.reporters} / ${t.teachers}` },
          {
            header: '在籍',
            align: 'right',
            cell: (t) => (
              <span>
                {t.students}
                {t.lastYear && (
                  <span className="ml-1 text-xs text-muted-foreground">
                    （去年 {t.lastYear.students}，{diffText(t.students, t.lastYear.students)}）
                  </span>
                )}
              </span>
            ),
          },
          { header: '試聽', align: 'right', cell: (t) => t.trials },
          { header: '留班', align: 'right', cell: (t) => t.retained },
          { header: '', cell: (t) => (t.behind ? <Behind /> : null) },
        ]}
      />
      <h2 className="mt-8 mb-3 text-lg font-semibold">講師排名（依在籍人數）</h2>
      <DataTable
        aria-label="講師排名"
        rows={stats.data?.teachers}
        rowKey={(t) => t.teacherId}
        loading={stats.isPending}
        error={stats.error}
        empty="這個月還沒有講師繳交月報"
        columns={[
          { header: '名次', align: 'right', cell: (t) => t.rank },
          { header: '講師', cell: (t) => t.teacherName },
          { header: '團隊', cell: (t) => t.teamName },
          { header: '在籍', align: 'right', cell: (t) => t.students },
          { header: '試聽', align: 'right', cell: (t) => t.trials },
          { header: '留班', align: 'right', cell: (t) => t.retained },
          {
            header: '留班率',
            align: 'right',
            cell: (t) =>
              t.retentionBasisPoints === null
                ? '—'
                : `${(t.retentionBasisPoints / 100).toFixed(1)}%`,
          },
          { header: '去年同月在籍', align: 'right', cell: (t) => t.lastYearStudents ?? '—' },
          { header: '', cell: (t) => (t.behind ? <Behind /> : null) },
        ]}
      />
    </>
  );
}
