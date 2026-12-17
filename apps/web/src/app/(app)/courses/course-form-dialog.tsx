'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';

type Course = components['schemas']['CourseDto'];

export function CourseFormDialog({
  course,
  onClose,
}: {
  course: Course | null;
  onClose: () => void;
}) {
  const [code, setCode] = useState(course?.code ?? '');
  const [name, setName] = useState(course?.name ?? '');
  const [subject, setSubject] = useState(course?.subject ?? '');
  const [gradeLevel, setGradeLevel] = useState(course?.gradeLevel ?? '');
  const [rate, setRate] = useState(course?.defaultHourlyRate?.toString() ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const rateValue = parseIntegerInput(rate);
  const errors = {
    code: !code.trim()
      ? '請輸入課程代碼'
      : !/^[A-Za-z0-9-]+$/.test(code.trim())
        ? '只能使用英數字與 -'
        : null,
    name: name.trim() ? null : '請輸入名稱',
    subject: subject.trim() ? null : '請輸入科目',
    rate: checkInteger(rateValue, '鐘點費', { min: 0 }),
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        code: code.trim(),
        name: name.trim(),
        subject: subject.trim(),
        gradeLevel: gradeLevel.trim() || null,
        defaultHourlyRate: rateValue,
      };
      return course
        ? unwrap(await api.PATCH('/courses/{id}', { params: { path: { id: course.id } }, body }))
        : unwrap(await api.POST('/courses', { body }));
    },
    invalidate: [['courses']],
    successMessage: course ? '已更新課程' : '已新增課程',
    toastOnError: false,
    onSuccess: onClose,
  });

  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={course ? '編輯課程' : '新增課程'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <Field
        label="課程代碼"
        htmlFor="code"
        required
        error={err('code')}
        hint="全公司唯一，例如 MATH-G7"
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
        <Field label="科目" htmlFor="subject" required error={err('subject')}>
          <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="年級" htmlFor="gradeLevel">
          <Input
            id="gradeLevel"
            value={gradeLevel}
            onChange={(e) => setGradeLevel(e.target.value)}
          />
        </Field>
      </div>
      <Field
        label="預設鐘點費（元／小時）"
        htmlFor="rate"
        error={err('rate')}
        hint="老師沒有個別費率時使用；可留空"
      >
        <Input
          id="rate"
          inputMode="numeric"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
