'use client';

import { toTaipeiDateString } from '@erp/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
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
import { formatDateTime, formatMoney } from '@/lib/format';
import { previewInvoiceLines } from '@/lib/invoice-preview';
import { useFeePlans } from './fee-plan-section';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';

type Klass = components['schemas']['ClassDto'];
type Student = components['schemas']['StudentDto'];

/** GET /sessions 一次最多查 93 天 */
const MAX_RANGE_DAYS = 92;

/**
 * 報名／插班。開班日前報名從第 1 堂開始；開班日當天或之後報名必須指定從第幾堂開始上（插班）。
 * 有排課時列出課堂讓使用者挑選，沒有排課時直接輸入堂次。
 */
export function EnrollDialog({ klass, onClose }: { klass: Klass; onClose: () => void }) {
  const router = useRouter();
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
    seq: checkInteger(seq, '開始堂次', { min: 1, max: klass.totalSessions }),
  };
  const hasErrors = Object.values(errors).some(Boolean);

  // 沒指定時後端用「下一堂尚未上的課」（未排課且未到開班日為第 1 堂），預覽用同樣的推算
  const implicitSeq = started ? (firstUpcoming?.seq ?? null) : 1;
  const effectiveSeq = seq !== null && !Number.isNaN(seq) ? seq : implicitSeq;

  const plans = useFeePlans(klass.id);
  const defaultPlan = plans.data?.find((p) => p.isDefault) ?? null;
  const preview =
    defaultPlan && effectiveSeq && effectiveSeq >= 1 && effectiveSeq <= klass.totalSessions
      ? previewInvoiceLines(defaultPlan.items, effectiveSeq, klass.totalSessions)
      : null;

  const enroll = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/classes/{classId}/enrollments', {
          params: { path: { classId: klass.id } },
          body: { studentId: (student as Student).id, startSessionSeq: seq ?? undefined },
        }),
      ),
    invalidate: [['enrollments'], ['classes'], ['fee-plans', klass.id], ['invoices']],
    successMessage: (e) => `${e.studentName} 已報名 ${e.className}`,
    toastOnError: false,
    onSuccess: async (e) => {
      // 報名時後端自動開立帳單；找到該筆帳單後直接前往
      const invoiceId = await findEnrollmentInvoice(e.studentId, e.id).catch(() => null);
      if (invoiceId) router.push(`/invoices/${invoiceId}`);
      else onClose();
    },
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
        error={showErrors ? errors.seq : null}
        hint={
          started
            ? '班級已開課，屬於插班；不選時從下一堂尚未上的課開始'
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

      <InvoicePreview
        loading={plans.isPending}
        hasPlan={!!defaultPlan}
        planName={defaultPlan?.name}
        seq={effectiveSeq}
        implicit={seq === null || Number.isNaN(seq)}
        totalSessions={klass.totalSessions}
        preview={preview}
      />
    </FormDialog>
  );
}

async function findEnrollmentInvoice(studentId: string, enrollmentId: string) {
  const page = unwrap(
    await api.GET('/invoices', { params: { query: { studentId, pageSize: 20 } } }),
  );
  return page.items.find((i) => i.enrollmentId === enrollmentId)?.id ?? null;
}

function InvoicePreview({
  loading,
  hasPlan,
  planName,
  seq,
  implicit,
  totalSessions,
  preview,
}: {
  loading: boolean;
  hasPlan: boolean;
  planName?: string;
  seq: number | null;
  implicit: boolean;
  totalSessions: number;
  preview: ReturnType<typeof previewInvoiceLines> | null;
}) {
  if (loading) return null;
  if (!hasPlan) {
    return (
      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        班級還沒有預設收費方案，無法報名。請先在班級頁建立收費方案。
      </p>
    );
  }
  if (!preview || !seq) return null;
  const midTerm = seq > 1;
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-sm" data-testid="enroll-preview">
      <p className="mb-2 font-medium">
        {midTerm
          ? `插班：第 ${seq} 堂起，剩餘 ${preview.remaining} / ${totalSessions} 堂`
          : `整期 ${totalSessions} 堂`}
        {implicit && midTerm && <span className="font-normal text-muted-foreground">（預估）</span>}
        <span className="ml-2 font-normal text-muted-foreground">方案：{planName}</span>
      </p>
      <ul className="space-y-1">
        {preview.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span>
              {l.name}
              {l.prorated && (
                <span className="ml-1 text-xs text-muted-foreground">
                  （{formatMoney(l.fullAmount)} × {preview.remaining}/{totalSessions}）
                </span>
              )}
            </span>
            <span className="tabular-nums">{formatMoney(l.amount)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t pt-2 font-semibold">
        <span>應收合計</span>
        <span className="tabular-nums" data-testid="enroll-preview-total">
          {formatMoney(preview.total)}
        </span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        零頭四捨五入到元；實際金額以開立的帳單為準。
      </p>
    </div>
  );
}
