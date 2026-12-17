'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import {
  OptionSelect,
  useClassroomOptions,
  useTeacherOptions,
} from '@/components/common/entity-selects';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import { minuteToTimeInput, timeInputToMinute } from '@/lib/calendar-time';
import { formatWeekday } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';

type Klass = components['schemas']['ClassDto'];
type Schedule = components['schemas']['ClassScheduleDto'];

/** 班級的週期排課規則（例如每週二 19:00–21:00，王老師，A101）。 */
export function ScheduleRuleDialog({
  klass,
  schedule,
  onClose,
}: {
  klass: Klass;
  schedule: Schedule | null;
  onClose: () => void;
}) {
  const teachers = useTeacherOptions();
  const classrooms = useClassroomOptions();
  const [weekday, setWeekday] = useState(String(schedule?.weekday ?? 2));
  const [start, setStart] = useState(minuteToTimeInput(schedule?.startMinute ?? 1140));
  const [end, setEnd] = useState(minuteToTimeInput(schedule?.endMinute ?? 1260));
  const [teacherId, setTeacherId] = useState(schedule?.teacherId ?? '');
  const [classroomId, setClassroomId] = useState(schedule?.classroomId ?? '');
  const [effectiveFrom, setEffectiveFrom] = useState(schedule?.effectiveFrom ?? klass.termStart);
  const [effectiveTo, setEffectiveTo] = useState(schedule?.effectiveTo ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const startMinute = timeInputToMinute(start);
  const endMinute = timeInputToMinute(end);
  const errors = {
    time:
      startMinute === null || endMinute === null
        ? '請輸入時間'
        : endMinute <= startMinute
          ? '下課時間必須晚於上課時間'
          : null,
    teacherId: teacherId ? null : '請選擇老師',
    effectiveFrom: effectiveFrom ? null : '請選擇生效日',
    effectiveTo: effectiveTo && effectiveTo < effectiveFrom ? '結束日不能早於生效日' : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        weekday: Number.parseInt(weekday, 10),
        startMinute: startMinute as number,
        endMinute: endMinute as number,
        teacherId,
        effectiveFrom,
      };
      return schedule
        ? unwrap(
            await api.PATCH('/classes/{classId}/schedules/{id}', {
              params: { path: { classId: klass.id, id: schedule.id } },
              body: { ...body, classroomId: classroomId || null, effectiveTo: effectiveTo || null },
            }),
          )
        : unwrap(
            await api.POST('/classes/{classId}/schedules', {
              params: { path: { classId: klass.id } },
              body: {
                ...body,
                classroomId: classroomId || undefined,
                effectiveTo: effectiveTo || undefined,
              },
            }),
          );
    },
    invalidate: [['class-schedules', klass.id]],
    successMessage: schedule ? '已更新排課規則' : '已新增排課規則',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={schedule ? '編輯排課規則' : '新增排課規則'}
      description="規則只決定展開課堂的方式；已展開的課堂請到課表個別改期。"
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <div className="grid grid-cols-3 gap-4">
        <Field label="星期" htmlFor="weekday" required>
          <OptionSelect
            id="weekday"
            value={weekday}
            onChange={setWeekday}
            options={[1, 2, 3, 4, 5, 6, 0].map((w) => ({ id: String(w), label: formatWeekday(w) }))}
          />
        </Field>
        <Field label="上課" htmlFor="start" required error={err('time')}>
          <Input
            id="start"
            type="time"
            step={900}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="下課" htmlFor="end" required>
          <Input
            id="end"
            type="time"
            step={900}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="老師" htmlFor="teacherId" required error={err('teacherId')}>
          <OptionSelect
            id="teacherId"
            value={teacherId}
            onChange={setTeacherId}
            loading={teachers.isPending}
            placeholder="選擇老師"
            options={(teachers.data ?? []).map((t) => ({ id: t.id, label: t.name }))}
          />
        </Field>
        <Field label="教室" htmlFor="classroomId">
          <OptionSelect
            id="classroomId"
            value={classroomId}
            onChange={setClassroomId}
            loading={classrooms.isPending}
            allowNone
            options={(classrooms.data ?? []).map((r) => ({
              id: r.id,
              label: `${r.name}（${r.capacity} 人）`,
            }))}
          />
        </Field>
        <Field label="生效日" htmlFor="effectiveFrom" required error={err('effectiveFrom')}>
          <Input
            id="effectiveFrom"
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
          />
        </Field>
        <Field
          label="結束日"
          htmlFor="effectiveTo"
          hint="留空表示到結業"
          error={err('effectiveTo')}
        >
          <Input
            id="effectiveTo"
            type="date"
            value={effectiveTo}
            onChange={(e) => setEffectiveTo(e.target.value)}
          />
        </Field>
      </div>
    </FormDialog>
  );
}
