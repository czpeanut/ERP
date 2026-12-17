'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { OptionSelect } from '@/components/common/entity-selects';
import { ErrorAlert } from '@/components/common/error-alert';
import { Field } from '@/components/common/field';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
  isoToTaipei,
  minuteToTimeInput,
  taipeiToIso,
  timeInputToMinute,
} from '@/lib/calendar-time';
import { formatDateTime } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';

type Entry = components['schemas']['TimetableEntryDto'];
type ConflictResult = components['schemas']['ConflictCheckResultDto'];

interface Option {
  id: string;
  label: string;
}

/**
 * 單堂課的異動：改期、換老師、換教室，或取消。
 * 儲存前可先「檢查衝突」（POST /scheduling/check）；儲存時後端仍會再檢查一次，衝突會列出內容。
 */
export function SessionDialog({
  entry,
  title,
  canEdit,
  teachers,
  classrooms,
  onClose,
}: {
  entry: Entry;
  title: string;
  canEdit: boolean;
  teachers: Option[];
  classrooms: Option[];
  onClose: () => void;
}) {
  const start = isoToTaipei(entry.startsAt);
  const end = isoToTaipei(entry.endsAt);
  const [date, setDate] = useState(start.date);
  const [startTime, setStartTime] = useState(minuteToTimeInput(start.minute));
  const [endTime, setEndTime] = useState(minuteToTimeInput(end.minute));
  const [teacherId, setTeacherId] = useState(entry.teacher.id);
  const [classroomId, setClassroomId] = useState(entry.classroomId ?? '');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [check, setCheck] = useState<ConflictResult | null>(null);

  const id = entry.id as string;
  const cancelled = entry.status === 'CANCELLED';
  const editable = canEdit && entry.status === 'SCHEDULED';

  const startMinute = timeInputToMinute(startTime);
  const endMinute = timeInputToMinute(endTime);
  const timeError =
    !date || startMinute === null || endMinute === null
      ? '請輸入日期與時間'
      : endMinute <= startMinute
        ? '結束時間必須晚於開始時間'
        : null;

  const candidate = () => ({
    startsAt: taipeiToIso(date, startMinute as number),
    endsAt: taipeiToIso(date, endMinute as number),
    teacherId,
    classroomId: classroomId || null,
  });

  const checkConflicts = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/scheduling/check', {
          body: {
            candidates: [{ ...candidate(), classId: entry.classId as string }],
            excludeSessionIds: [id],
          },
        }),
      ),
    toastOnError: false,
    onSuccess: setCheck,
  });

  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(await api.PATCH('/sessions/{id}', { params: { path: { id } }, body: candidate() })),
    invalidate: [['sessions']],
    successMessage: '已更新課堂',
    toastOnError: false,
    onSuccess: onClose,
  });

  const cancel = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/sessions/{id}/cancel', {
          params: { path: { id } },
          body: { reason: reason.trim() },
        }),
      ),
    invalidate: [['sessions']],
    successMessage: '已取消課堂',
    toastOnError: false,
    onSuccess: onClose,
  });

  const error = save.error ?? cancel.error ?? checkConflicts.error;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {formatDateTime(entry.startsAt)} – {formatDateTime(entry.endsAt).slice(11)}・
            {entry.teacher.name}
            {entry.isMakeup ? '・補課' : ''}
          </DialogDescription>
        </DialogHeader>

        {cancelled && (
          <Alert>
            <AlertTitle>這堂課已取消</AlertTitle>
            {entry.cancelReason && <AlertDescription>原因：{entry.cancelReason}</AlertDescription>}
          </Alert>
        )}

        {editable && !cancelling && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!timeError) save.mutate();
            }}
            onChange={() => setCheck(null)}
          >
            <Field label="日期" htmlFor="date" required error={timeError}>
              <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="開始" htmlFor="start" required>
                <Input
                  id="start"
                  type="time"
                  step={900}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </Field>
              <Field label="結束" htmlFor="end" required>
                <Input
                  id="end"
                  type="time"
                  step={900}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </Field>
              <Field label="老師" htmlFor="teacherId" required>
                <OptionSelect
                  id="teacherId"
                  value={teacherId}
                  onChange={(v) => (setTeacherId(v), setCheck(null))}
                  options={
                    teachers.some((t) => t.id === entry.teacher.id)
                      ? teachers
                      : [...teachers, { id: entry.teacher.id, label: entry.teacher.name }]
                  }
                />
              </Field>
              <Field label="教室" htmlFor="classroomId">
                <OptionSelect
                  id="classroomId"
                  value={classroomId}
                  onChange={(v) => (setClassroomId(v), setCheck(null))}
                  allowNone
                  options={classrooms}
                />
              </Field>
            </div>
            {check &&
              (check.ok ? (
                <Alert data-testid="check-ok">
                  <AlertTitle>沒有衝突</AlertTitle>
                </Alert>
              ) : (
                <Alert variant="destructive" data-testid="check-conflicts">
                  <AlertTitle>有 {check.conflicts.length} 個衝突</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc pl-5">
                      {check.conflicts.map((c, i) => (
                        <li key={i}>{c.message}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ))}
            {error ? <ErrorAlert error={error} /> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!!timeError || checkConflicts.isPending}
                onClick={() => checkConflicts.mutate()}
              >
                檢查衝突
              </Button>
              <Button type="submit" disabled={!!timeError || save.isPending}>
                {save.isPending ? '儲存中…' : '儲存異動'}
              </Button>
            </div>
            <Separator />
            <Button
              type="button"
              variant="outline"
              className="w-full text-destructive"
              onClick={() => setCancelling(true)}
            >
              取消這堂課…
            </Button>
          </form>
        )}

        {editable && cancelling && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim()) cancel.mutate();
            }}
          >
            <Field label="取消原因" htmlFor="reason" required hint="例如：颱風停課、老師請假">
              <Textarea
                id="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
              />
            </Field>
            {cancel.error ? <ErrorAlert error={cancel.error} /> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCancelling(false)}>
                返回
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={!reason.trim() || cancel.isPending}
              >
                確認取消課堂
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
