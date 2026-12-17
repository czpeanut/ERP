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
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { isHqAdmin } from '@/lib/auth/permissions';
import { SCHOOL_LEVEL_LABELS, type SchoolLevel } from '@/lib/organization';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { planKeys } from '@/lib/schedule-plans';
import { useApiMutation } from '@/lib/use-api-mutation';

type Klass = components['schemas']['ClassDto'];

const NONE = 'NONE';

/**
 * 新增或編輯班級。已有報名的班級不能改課程或總堂數（後端會擋，並回傳原因）。
 * 課表版本只有總部可以設定；只能放進排課中的版本。
 */
export function ClassFormDialog({
  klass,
  defaults,
  onClose,
  onSaved,
}: {
  klass: Klass | null;
  defaults?: { planId?: string };
  onClose: () => void;
  onSaved?: (klass: Klass) => void;
}) {
  const hq = isHqAdmin(useCurrentUser());
  const [planId, setPlanId] = useState(klass?.planId ?? defaults?.planId ?? NONE);
  const [schoolLevel, setSchoolLevel] = useState<string>(klass?.schoolLevel ?? NONE);
  const [grade, setGrade] = useState<string>(klass?.grade?.toString() ?? NONE);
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
  const plans = useQuery({
    queryKey: [...planKeys.all, { status: 'DRAFTING' }],
    queryFn: async () =>
      unwrap(await api.GET('/schedule-plans', { params: { query: { status: 'DRAFTING' } } })),
    enabled: hq,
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
        schoolLevel: schoolLevel === NONE ? null : (schoolLevel as SchoolLevel),
        grade: grade === NONE ? null : Number(grade),
        // 只有總部可以設定課表版本；分校不送這個欄位
        ...(hq ? { planId: planId === NONE ? null : planId } : {}),
      };
      return klass
        ? unwrap(await api.PATCH('/classes/{id}', { params: { path: { id: klass.id } }, body }))
        : unwrap(await api.POST('/classes', { body }));
    },
    invalidate: [['classes'], planKeys.all],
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
        <Field label="學制" htmlFor="schoolLevel">
          <Select value={schoolLevel} onValueChange={setSchoolLevel}>
            <SelectTrigger id="schoolLevel" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>不指定</SelectItem>
              {(Object.keys(SCHOOL_LEVEL_LABELS) as SchoolLevel[]).map((l) => (
                <SelectItem key={l} value={l}>
                  {SCHOOL_LEVEL_LABELS[l]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="年級" htmlFor="grade" hint="學年升級時使用：三年級不再複製">
          <Select value={grade} onValueChange={setGrade}>
            <SelectTrigger id="grade" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>不指定</SelectItem>
              {['1', '2', '3'].map((g) => (
                <SelectItem key={g} value={g}>
                  {['一', '二', '三'][Number(g) - 1]}年級
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {hq && (
        <Field label="課表版本" htmlFor="planId" hint="放進版本後依校稿流程鎖定，只有總部可以排課">
          <Select value={planId} onValueChange={setPlanId}>
            <SelectTrigger id="planId" className="w-full">
              <SelectValue placeholder={plans.isPending ? '載入中…' : undefined} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>不屬於課表版本</SelectItem>
              {planId !== NONE && !plans.data?.some((p) => p.id === planId) && (
                <SelectItem value={planId}>目前的版本</SelectItem>
              )}
              {plans.data?.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.term} {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </FormDialog>
  );
}
