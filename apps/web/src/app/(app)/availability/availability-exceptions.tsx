'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { taipeiToIso, timeInputToMinute } from '@/lib/calendar-time';
import { addDays, todayTaipei } from '@/lib/dates';
import { formatDateTime } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';

type Kind = components['schemas']['AvailabilityExceptionDto']['kind'];

const KIND_LABELS: Record<Kind, string> = {
  UNAVAILABLE: '請假／不可上課',
  EXTRA: '加開可上課',
};

/** 顯示今天起 90 天內的例外 */
const RANGE_DAYS = 90;

/** 特定日期的例外：請假（這段時間不可上課）或加開（任何分校皆可）。 */
export function AvailabilityExceptions({ teacherId }: { teacherId: string }) {
  const [adding, setAdding] = useState(false);
  const from = todayTaipei();
  const to = addDays(from, RANGE_DAYS);

  const query = useQuery({
    queryKey: ['availability', teacherId, 'exceptions', { from, to }],
    queryFn: async () =>
      unwrap(
        await api.GET('/teachers/{teacherId}/availability-exceptions', {
          params: { path: { teacherId }, query: { from, to } },
        }),
      ),
  });

  const remove = useApiMutation({
    mutationFn: async (exceptionId: string) =>
      unwrap(
        await api.DELETE('/teachers/{teacherId}/availability-exceptions/{exceptionId}', {
          params: { path: { teacherId, exceptionId } },
        }),
      ),
    invalidate: [['availability', teacherId]],
    successMessage: '已刪除例外',
  });

  return (
    <section aria-labelledby="exceptions-title">
      <div className="mb-2 flex items-end justify-between gap-2">
        <div>
          <h2 id="exceptions-title" className="text-lg font-semibold">
            特定日期例外
          </h2>
          <p className="text-xs text-muted-foreground">今天起 {RANGE_DAYS} 天內</p>
        </div>
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          新增例外
        </Button>
      </div>
      <DataTable
        aria-label="例外列表"
        rows={query.data}
        rowKey={(e) => e.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有例外"
        columns={[
          {
            header: '類型',
            cell: (e) => (
              <Badge variant={e.kind === 'UNAVAILABLE' ? 'destructive' : 'secondary'}>
                {KIND_LABELS[e.kind]}
              </Badge>
            ),
          },
          { header: '開始', cell: (e) => formatDateTime(e.startsAt) },
          { header: '結束', cell: (e) => formatDateTime(e.endsAt) },
          { header: '原因', cell: (e) => e.reason ?? '—' },
          {
            header: <span className="sr-only">操作</span>,
            align: 'right',
            cell: (e) => (
              <Button
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => remove.mutate(e.id)}
              >
                刪除
              </Button>
            ),
          },
        ]}
      />
      {adding && <ExceptionDialog teacherId={teacherId} onClose={() => setAdding(false)} />}
    </section>
  );
}

function ExceptionDialog({ teacherId, onClose }: { teacherId: string; onClose: () => void }) {
  const [kind, setKind] = useState<Kind>('UNAVAILABLE');
  const [date, setDate] = useState(todayTaipei());
  const [start, setStart] = useState('08:00');
  const [end, setEnd] = useState('22:00');
  const [reason, setReason] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  const startMinute = timeInputToMinute(start);
  const endMinute = timeInputToMinute(end);
  const timeError =
    !date || startMinute === null || endMinute === null
      ? '請輸入日期與時間'
      : endMinute <= startMinute
        ? '結束時間必須晚於開始時間'
        : null;

  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/teachers/{teacherId}/availability-exceptions', {
          params: { path: { teacherId } },
          body: {
            kind,
            startsAt: taipeiToIso(date, startMinute as number),
            endsAt: taipeiToIso(date, endMinute as number),
            reason: reason.trim() || undefined,
          },
        }),
      ),
    invalidate: [['availability', teacherId]],
    successMessage: '已新增例外',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="新增例外"
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!timeError) save.mutate();
      }}
    >
      <Field label="類型" htmlFor="kind" required>
        <OptionSelect
          id="kind"
          value={kind}
          onChange={(v) => setKind(v as Kind)}
          options={(Object.keys(KIND_LABELS) as Kind[]).map((k) => ({
            id: k,
            label: KIND_LABELS[k],
          }))}
        />
      </Field>
      <Field label="日期" htmlFor="date" required error={showErrors ? timeError : null}>
        <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="開始" htmlFor="start" required>
          <Input
            id="start"
            type="time"
            step={900}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="結束" htmlFor="end" required>
          <Input
            id="end"
            type="time"
            step={900}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>
      <Field label="原因" htmlFor="reason">
        <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
