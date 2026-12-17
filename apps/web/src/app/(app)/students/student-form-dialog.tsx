'use client';

import { ErrorCode } from '@erp/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap, type ApiError } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useApiMutation } from '@/lib/use-api-mutation';

type Student = components['schemas']['StudentDto'];
type Candidate = components['schemas']['DuplicateCandidateDto'];

interface GuardianRow {
  key: number;
  name: string;
  phone: string;
  relation: string;
}
let nextKey = 1;

/**
 * 新增或編輯學生。新增時可一併建立家長。
 * 姓名＋電話與既有學生相同時後端回 409 DUPLICATE（details.candidates），
 * 畫面列出可能重複的學生，確認不是同一人才帶 allowDuplicate 重新送出。
 */
export function StudentFormDialog({
  student,
  onClose,
  onSaved,
}: {
  student: Student | null;
  onClose: () => void;
  onSaved?: (s: Student) => void;
}) {
  const [name, setName] = useState(student?.name ?? '');
  const [code, setCode] = useState(student?.code ?? '');
  const [birthDate, setBirthDate] = useState(student?.birthDate ?? '');
  const [school, setSchool] = useState(student?.school ?? '');
  const [grade, setGrade] = useState(student?.grade ?? '');
  const [phone, setPhone] = useState(student?.phone ?? '');
  const [note, setNote] = useState(student?.note ?? '');
  const [guardians, setGuardians] = useState<GuardianRow[]>(
    student ? [] : [{ key: nextKey++, name: '', phone: '', relation: '母' }],
  );
  const [duplicates, setDuplicates] = useState<Candidate[] | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const filledGuardians = guardians.filter((g) => g.name.trim() || g.phone.trim());
  const errors = {
    name: name.trim() ? null : '請輸入姓名',
    guardians: filledGuardians.some((g) => !g.name.trim() || !g.phone.trim() || !g.relation.trim())
      ? '家長需填寫姓名、電話與關係'
      : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = useApiMutation({
    mutationFn: async (allowDuplicate: boolean) => {
      const base = {
        name: name.trim(),
        code: code.trim() || undefined,
        birthDate: birthDate || undefined,
        school: school.trim() || undefined,
        grade: grade.trim() || undefined,
        phone: phone.trim() || undefined,
        note: note.trim() || undefined,
      };
      if (student) {
        return unwrap(
          await api.PATCH('/students/{id}', {
            params: { path: { id: student.id } },
            body: {
              ...base,
              birthDate: birthDate || null,
              school: school.trim() || null,
              grade: grade.trim() || null,
              phone: phone.trim() || null,
              note: note.trim() || null,
            },
          }),
        );
      }
      return unwrap(
        await api.POST('/students', {
          body: {
            ...base,
            allowDuplicate: allowDuplicate || undefined,
            guardians: filledGuardians.map((g, i) => ({
              name: g.name.trim(),
              phone: g.phone.trim(),
              relation: g.relation.trim(),
              isPrimary: i === 0,
            })),
          },
        }),
      );
    },
    invalidate: [['students'], ['guardians']],
    successMessage: student ? '已更新學生資料' : '已新增學生',
    toastOnError: false,
    onSuccess: (s) => {
      onSaved?.(s);
      onClose();
    },
  });

  // 重複學生：顯示候選清單，不當成一般錯誤
  const dupError =
    save.error?.code === ErrorCode.DUPLICATE && Array.isArray(save.error.details?.candidates)
      ? (save.error.details.candidates as Candidate[])
      : null;
  const shownDuplicates = duplicates ?? dupError;
  const otherError: ApiError | null = dupError ? null : save.error;

  const update = (key: number, patch: Partial<GuardianRow>) =>
    setGuardians((gs) => gs.map((g) => (g.key === key ? { ...g, ...patch } : g)));

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={student ? '編輯學生' : '新增學生'}
      submitLabel={shownDuplicates ? '不是同一人，仍要新增' : '儲存'}
      submitting={save.isPending}
      error={otherError}
      onSubmit={() => {
        setShowErrors(true);
        if (hasErrors) return;
        if (shownDuplicates) setDuplicates(shownDuplicates);
        save.mutate(!!shownDuplicates);
      }}
    >
      {shownDuplicates && (
        <Alert data-testid="duplicate-students">
          <AlertTitle>可能已有這位學生</AlertTitle>
          <AlertDescription>
            <p>姓名與電話和以下學生相同，請先確認是否為同一人：</p>
            <ul className="list-disc pl-5">
              {shownDuplicates.map((c) => (
                <li key={c.id}>
                  <a
                    href={`/students/${c.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {c.code} {c.name}
                  </a>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Field label="姓名" htmlFor="name" required error={showErrors ? errors.name : null}>
          <Input
            id="name"
            value={name}
            onChange={(e) => (setName(e.target.value), setDuplicates(null), save.reset())}
          />
        </Field>
        <Field label="學號" htmlFor="code" hint={student ? undefined : '留空自動產生'}>
          <Input
            id="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="font-mono"
          />
        </Field>
        <Field label="學生電話" htmlFor="phone">
          <Input
            id="phone"
            value={phone}
            onChange={(e) => (setPhone(e.target.value), setDuplicates(null), save.reset())}
          />
        </Field>
        <Field label="生日" htmlFor="birthDate">
          <Input
            id="birthDate"
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
          />
        </Field>
        <Field label="學校" htmlFor="school">
          <Input id="school" value={school} onChange={(e) => setSchool(e.target.value)} />
        </Field>
        <Field label="年級" htmlFor="grade">
          <Input id="grade" value={grade} onChange={(e) => setGrade(e.target.value)} />
        </Field>
      </div>
      <Field label="備註" htmlFor="note">
        <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
      </Field>

      {!student && (
        <div className="space-y-2" role="group" aria-label="家長">
          <Label>家長／緊急聯絡人</Label>
          {guardians.map((g, i) => (
            <div key={g.key} className="grid grid-cols-[1fr_1fr_5rem_2rem] gap-2">
              <Input
                aria-label={`家長 ${i + 1} 姓名`}
                placeholder="姓名"
                value={g.name}
                onChange={(e) => update(g.key, { name: e.target.value })}
              />
              <Input
                aria-label={`家長 ${i + 1} 電話`}
                placeholder="電話"
                value={g.phone}
                onChange={(e) => (
                  update(g.key, { phone: e.target.value }),
                  setDuplicates(null),
                  save.reset()
                )}
              />
              <Input
                aria-label={`家長 ${i + 1} 關係`}
                placeholder="關係"
                value={g.relation}
                onChange={(e) => update(g.key, { relation: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`刪除家長 ${i + 1}`}
                onClick={() => setGuardians((gs) => gs.filter((x) => x.key !== g.key))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          {showErrors && errors.guardians && (
            <p className="text-xs text-destructive">{errors.guardians}</p>
          )}
          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setGuardians((gs) => [
                  ...gs,
                  { key: nextKey++, name: '', phone: '', relation: '父' },
                ])
              }
            >
              <Plus className="size-4" />
              新增家長
            </Button>
            <p className="text-xs text-muted-foreground">
              第一位為主要聯絡人；已建檔的家長可在學生頁連結
            </p>
          </div>
        </div>
      )}
    </FormDialog>
  );
}
