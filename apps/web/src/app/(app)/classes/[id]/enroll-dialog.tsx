'use client';

import { toTaipeiDateString } from '@erp/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { SearchInput } from '@/components/common/search-input';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { addDays, minDate, todayTaipei } from '@/lib/dates';
import { formatDateTime } from '@/lib/format';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';
import { cn } from '@/lib/utils';

type Klass = components['schemas']['ClassDto'];
type Student = components['schemas']['StudentDto'];

/** GET /sessions 一次最多查 93 天 */
const MAX_RANGE_DAYS = 92;

/**
 * 報名／插班。開班日前報名從第 1 堂開始；開班日當天或之後報名必須指定從第幾堂開始上（插班）。
 * 有排課時列出課堂讓使用者挑選，沒有排課時直接輸入堂次。
 */
export function EnrollDialog({ klass, onClose }: { klass: Klass; onClose: () => void }) {
  const today = todayTaipei();
  const started = today >= klass.termStart;

  const [q, setQ] = useState('');
  const [student, setStudent] = useState<Student | null>(null);
  const [seqText, setSeqText] = useState(started ? '' : '1');
  const [showErrors, setShowErrors] = useState(false);

  const students = useQuery({
    queryKey: ['students', 'search', q],
    queryFn: async () =>
      unwrap(await api.GET('/students', { params: { query: { q, pageSize: 8 } } })).items,
    enabled: q.length > 0,
  });

  const sessions = useQuery({
    queryKey: ['sessions', { classId: klass.id }],
    queryFn: async () =>
      unwrap(
        await api.GET('/sessions', {
          params: {
            query: {
              classId: klass.id,
              from: klass.termStart,
              to: minDate(klass.termEnd, addDays(klass.termStart, MAX_RANGE_DAYS)),
            },
          },
        }),
      ),
  });
  const seqOptions = (sessions.data ?? [])
    .filter((s): s is typeof s & { seq: number } => s.seq !== null && !s.isMakeup)
    .sort((a, b) => a.seq - b.seq);
  // 插班時預設為今天之後的第一堂
  // 課堂日期以台北時間判斷
  const firstUpcoming = seqOptions.find((s) => toTaipeiDateString(new Date(s.startsAt)) >= today);

  const seq = parseIntegerInput(seqText);
  const errors = {
    student: student ? null : '請選擇學生',
    seq: checkInteger(seq, '開始堂次', {
      required: started,
      min: 1,
      max: klass.totalSessions,
    }),
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const remaining = seq && !Number.isNaN(seq) ? klass.totalSessions - seq + 1 : null;

  const enroll = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/classes/{classId}/enrollments', {
          params: { path: { classId: klass.id } },
          body: { studentId: (student as Student).id, startSessionSeq: seq ?? undefined },
        }),
      ),
    invalidate: [['enrollments'], ['classes']],
    successMessage: (e) => `${e.studentName} 已報名 ${e.className}`,
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={started ? '插班報名' : '報名'}
      description={`${klass.name}（共 ${klass.totalSessions} 堂）`}
      submitLabel="確認報名"
      submitting={enroll.isPending}
      error={enroll.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) enroll.mutate();
      }}
    >
      <Field
        label="學生"
        htmlFor="student-search"
        required
        error={showErrors ? errors.student : null}
      >
        {student ? (
          <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
            <span>
              <span className="font-mono text-muted-foreground">{student.code}</span> {student.name}
              {student.school && <span className="text-muted-foreground">・{student.school}</span>}
            </span>
            <button
              type="button"
              className="text-xs text-muted-foreground underline"
              onClick={() => setStudent(null)}
            >
              重新選擇
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <SearchInput
              value={q}
              onChange={setQ}
              placeholder="輸入姓名或學號搜尋"
              className="w-full"
            />
            {q && (
              <ul
                className="max-h-48 overflow-y-auto rounded-md border text-sm"
                aria-label="搜尋結果"
              >
                {students.isPending ? (
                  <li className="px-3 py-2 text-muted-foreground">搜尋中…</li>
                ) : students.data?.length ? (
                  students.data.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => setStudent(s)}
                        className="w-full px-3 py-2 text-left hover:bg-muted"
                      >
                        <span className="font-mono text-muted-foreground">{s.code}</span> {s.name}
                        {s.grade && <span className="text-muted-foreground">・{s.grade}</span>}
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="px-3 py-2 text-muted-foreground">找不到符合的學生</li>
                )}
              </ul>
            )}
          </div>
        )}
      </Field>

      <Field
        label="從第幾堂開始上"
        htmlFor="startSessionSeq"
        required={started}
        error={showErrors ? errors.seq : null}
        hint={
          started
            ? '班級已開課，屬於插班，學費依剩餘堂數比例計算'
            : '開班前報名，從第 1 堂開始；如需插班可修改'
        }
      >
        {seqOptions.length > 0 ? (
          <Select value={seqText} onValueChange={setSeqText}>
            <SelectTrigger id="startSessionSeq" className="w-full">
              <SelectValue
                placeholder={
                  firstUpcoming ? `建議：第 ${firstUpcoming.seq} 堂（下一堂課）` : '選擇堂次'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {seqOptions.map((s) => (
                <SelectItem
                  key={s.id ?? s.seq}
                  value={String(s.seq)}
                  disabled={s.status === 'CANCELLED'}
                >
                  第 {s.seq} 堂・{formatDateTime(s.startsAt)}
                  {toTaipeiDateString(new Date(s.startsAt)) < today ? '（已上過）' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Input
            id="startSessionSeq"
            inputMode="numeric"
            value={seqText}
            onChange={(e) => setSeqText(e.target.value)}
            placeholder={`1 – ${klass.totalSessions}`}
          />
        )}
      </Field>

      {remaining !== null && remaining > 0 && remaining <= klass.totalSessions && (
        <p
          className={cn(
            'rounded-md bg-muted px-3 py-2 text-sm',
            remaining < klass.totalSessions && 'text-amber-800',
          )}
          data-testid="enroll-remaining"
        >
          {remaining < klass.totalSessions
            ? `插班：剩餘 ${remaining} / ${klass.totalSessions} 堂，學費依比例計算（零頭四捨五入到元）。`
            : `整期 ${klass.totalSessions} 堂。`}
        </p>
      )}
    </FormDialog>
  );
}
