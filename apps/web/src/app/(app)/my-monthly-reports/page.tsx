'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { defaultMonth, MonthSelect } from '@/components/ops/month-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/format';
import { monthLabel, opsKeys } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';

type Row = Awaited<ReturnType<typeof load>>[number];
const load = async (month: string) =>
  unwrap(await api.GET('/me/monthly-reports', { params: { query: { month } } }));

/** 講師每月繳交團隊月報（每月 1～7 日會提醒上個月還沒繳交的月報）。 */
export default function MyMonthlyReportsPage() {
  const [month, setMonth] = useState(defaultMonth());
  const reports = useQuery({ queryKey: [...opsKeys.myMonthly, month], queryFn: () => load(month) });
  return (
    <>
      <PageHeader title="團隊月報" description="每月繳交在籍、試聽、留班人數；繳交後仍可修改。" />
      <div className="mb-4">
        <MonthSelect value={month} onChange={setMonth} />
      </div>
      {reports.isPending ? (
        <PageLoading />
      ) : reports.error ? (
        <ErrorAlert error={reports.error} />
      ) : reports.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">你還沒有加入任何團隊。</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {reports.data.map((r) => (
            <ReportCard key={`${r.teamId}:${month}`} row={r} />
          ))}
        </div>
      )}
    </>
  );
}

function ReportCard({ row }: { row: Row }) {
  const [students, setStudents] = useState(String(row.report?.students ?? ''));
  const [trials, setTrials] = useState(String(row.report?.trials ?? ''));
  const [retained, setRetained] = useState(String(row.report?.retained ?? ''));
  const [note, setNote] = useState(row.report?.note ?? '');
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/me/monthly-reports', {
          body: {
            teamId: row.teamId,
            month: row.month,
            students: Number(students),
            trials: Number(trials),
            retained: Number(retained),
            note: note.trim() || null,
          },
        }),
      ),
    invalidate: [opsKeys.myMonthly],
    successMessage: '已繳交月報',
  });
  const id = (k: string) => `${row.teamId}-${k}`;
  const num = (v: string) => /^\d+$/.test(v);
  return (
    <form
      className="space-y-3 rounded-md border bg-background p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div>
        <h2 className="font-semibold">{row.teamName}</h2>
        <p className="text-xs text-muted-foreground">
          {monthLabel(row.month)}・
          {row.report ? `已繳交（${formatDateTime(row.report.updatedAt)} 更新）` : '尚未繳交'}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            ['students', '在籍人數', students, setStudents],
            ['trials', '試聽人數', trials, setTrials],
            ['retained', '留班人數', retained, setRetained],
          ] as const
        ).map(([k, label, value, set]) => (
          <div key={k} className="space-y-1.5">
            <Label htmlFor={id(k)}>{label}</Label>
            <Input
              id={id(k)}
              type="number"
              min={0}
              required
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </div>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id('note')}>備註</Label>
        <Textarea id={id('note')} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={save.isPending || !num(students) || !num(trials) || !num(retained)}
        >
          {row.report ? '更新' : '繳交'}
        </Button>
      </div>
    </form>
  );
}
