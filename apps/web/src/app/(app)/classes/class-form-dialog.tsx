'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';

type Klass = components['schemas']['ClassDto'];

/** 新增或編輯班級。已有報名的班級不能改課程或總堂數（後端會擋，並回傳原因）。 */
export function ClassFormDialog({
  klass,
  onClose,
  onSaved,
}: {
  klass: Klass | null;
  onClose: () => void;
  onSaved?: (klass: Klass) => void;
}) {
  const [courseId, setCourseId] = useState(klass?.courseId ?? '');
  const [code, setCode] = useState(klass?.code ?? '');
  const [name, setName] = useState(klass?.name ?? '');
  const [termStart, setTermStart] = useState(klass?.termStart ?? '');
  const [termEnd, setTermEnd] = useState(klass?.termEnd ?? '');
  const [totalSessions, setTotalSessions] = useState(klass?.totalSessions.toString() ?? '');
  const [capacity, setCapacity] = useState(klass?.capacity.toString() ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const courses = useQuery({
    queryKey: ['courses', 'options'],
    queryFn: async () =>
      unwrap(await api.GET('/courses', { params: { query: { pageSize: 100 } } })).items,
  });
  // 編輯時，原本的課程即使已停用也要顯示
  const courseOptions =
    klass && courses.data && !courses.data.some((c) => c.id === klass.courseId)
      ? [...courses.data, { ...klass.course, active: false }]
      : (courses.data ?? []);

  const sessionsValue = parseIntegerInput(totalSessions);
  const capacityValue = parseIntegerInput(capacity);
  const errors = {
    courseId: courseId ? null : '請選擇課程',
    code: !code.trim()
      ? '請輸入班級代碼'
      : !/^[A-Za-z0-9-]+$/.test(code.trim())
        ? '只能使用英數字與 -'
        : null,
    name: name.trim() ? null : '請輸入名稱',
    termStart: termStart ? null : '請選擇開班日',
    termEnd: !termEnd
      ? '請選擇結業日'
      : termStart && termEnd < termStart
        ? '結業日不能早於開班日'
        : null,
    totalSessions: checkInteger(sessionsValue, '總堂數', { required: true, min: 1 }),
    capacity: checkInteger(capacityValue, '人數上限', { required: true, min: 1 }),
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        courseId,
        code: code.trim(),
        name: name.trim(),
        termStart,
        termEnd,
        totalSessions: sessionsValue as number,
        capacity: capacityValue as number,
      };
      return klass
        ? unwrap(await api.PATCH('/classes/{id}', { params: { path: { id: klass.id } }, body }))
        : unwrap(await api.POST('/classes', { body }));
    },
    invalidate: [['classes']],
    successMessage: klass ? '已更新班級' : '已新增班級',
    toastOnError: false,
    onSuccess: (saved) => {
      onSaved?.(saved);
      onClose();
    },
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={klass ? '編輯班級' : '新增班級'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <Field label="課程" htmlFor="courseId" required error={err('courseId')}>
        <Select value={courseId} onValueChange={setCourseId}>
          <SelectTrigger id="courseId" className="w-full">
            <SelectValue placeholder={courses.isPending ? '載入中…' : '選擇課程'} />
          </SelectTrigger>
          <SelectContent>
            {courseOptions.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.code} {c.name}
                {'active' in c && !c.active ? '（已停用）' : ''}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field
        label="班級代碼"
        htmlFor="code"
        required
        error={err('code')}
        hint="分校內唯一，例如 2027S-MATH-G7A"
      >
        <Input
          id="code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono"
        />
      </Field>
      <Field label="名稱" htmlFor="name" required error={err('name')}>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="開班日" htmlFor="termStart" required error={err('termStart')}>
          <Input
            id="termStart"
            type="date"
            value={termStart}
            onChange={(e) => setTermStart(e.target.value)}
          />
        </Field>
        <Field label="結業日" htmlFor="termEnd" required error={err('termEnd')}>
          <Input
            id="termEnd"
            type="date"
            value={termEnd}
            onChange={(e) => setTermEnd(e.target.value)}
          />
        </Field>
        <Field
          label="總堂數"
          htmlFor="totalSessions"
          required
          error={err('totalSessions')}
          hint="插班與退費計算的分母"
        >
          <Input
            id="totalSessions"
            inputMode="numeric"
            value={totalSessions}
            onChange={(e) => setTotalSessions(e.target.value)}
          />
        </Field>
        <Field label="人數上限" htmlFor="capacity" required error={err('capacity')}>
          <Input
            id="capacity"
            inputMode="numeric"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </Field>
      </div>
    </FormDialog>
  );
}
