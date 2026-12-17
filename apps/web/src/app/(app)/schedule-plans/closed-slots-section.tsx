'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatMinuteOfDay, formatWeekday } from '@/lib/format';
import { planKeys, WEEKDAY_ORDER } from '@/lib/schedule-plans';
import { useApiMutation } from '@/lib/use-api-mutation';

const toMinute = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** 分校每週固定的不營業時段；排課規則不可落在這些時段。 */
export function ClosedSlotsSection({ canEdit }: { canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const slots = useQuery({
    queryKey: planKeys.closedSlots,
    queryFn: async () => unwrap(await api.GET('/closed-slots')),
  });
  const remove = useApiMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.DELETE('/closed-slots/{id}', { params: { path: { id } } })),
    invalidate: [planKeys.closedSlots],
    successMessage: '已刪除不營業時段',
  });

  return (
    <section className="mt-10" aria-labelledby="closed-title">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 id="closed-title" className="text-lg font-semibold">
            不營業時段
          </h2>
          <p className="text-sm text-muted-foreground">每週固定不上課的時段，排課時會檢查。</p>
        </div>
        {canEdit && (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus className="size-4" />
            新增
          </Button>
        )}
      </div>
      <DataTable
        aria-label="不營業時段"
        rows={slots.data}
        rowKey={(s) => s.id}
        loading={slots.isPending}
        error={slots.error}
        empty="沒有設定不營業時段"
        columns={[
          { header: '星期', cell: (s) => formatWeekday(s.weekday) },
          {
            header: '時間',
            cell: (s) =>
              s.startMinute === 0 && s.endMinute === 1440
                ? '整天'
                : `${formatMinuteOfDay(s.startMinute)}–${formatMinuteOfDay(s.endMinute)}`,
          },
          { header: '備註', cell: (s) => s.note ?? '—' },
          ...(canEdit
            ? [
                {
                  header: <span className="sr-only">操作</span>,
                  align: 'right' as const,
                  cell: (s: { id: string }) => (
                    <Button variant="ghost" size="sm" onClick={() => remove.mutate(s.id)}>
                      刪除
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
      {adding && <ClosedSlotDialog onClose={() => setAdding(false)} />}
    </section>
  );
}

function ClosedSlotDialog({ onClose }: { onClose: () => void }) {
  const [weekday, setWeekday] = useState('0');
  const [start, setStart] = useState('00:00');
  const [end, setEnd] = useState('24:00');
  const [note, setNote] = useState('');
  const startMinute = toMinute(start);
  const endMinute = end === '00:00' || end === '24:00' ? 1440 : toMinute(end);
  const invalid = startMinute >= endMinute;
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/closed-slots', {
          body: { weekday: Number(weekday), startMinute, endMinute, note: note.trim() || null },
        }),
      ),
    invalidate: [planKeys.closedSlots],
    successMessage: '已新增不營業時段',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="新增不營業時段"
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => !invalid && save.mutate()}
    >
      <Field label="星期" htmlFor="slotWeekday" required>
        <Select value={weekday} onValueChange={setWeekday}>
          <SelectTrigger id="slotWeekday" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {WEEKDAY_ORDER.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {formatWeekday(d)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="開始" htmlFor="slotStart" required>
          <Input
            id="slotStart"
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field
          label="結束"
          htmlFor="slotEnd"
          required
          error={invalid ? '結束必須晚於開始' : null}
          hint="00:00 表示到午夜"
        >
          <Input
            id="slotEnd"
            type="time"
            value={end === '24:00' ? '00:00' : end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>
      <Field label="備註" htmlFor="slotNote">
        <Input id="slotNote" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
