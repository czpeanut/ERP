'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useRegions } from '@/lib/organization';
import { useApiMutation } from '@/lib/use-api-mutation';

type Teacher = components['schemas']['TeacherDto'];

const NONE = 'NONE';

/**
 * 新增或編輯老師。關聯登入帳號（讓老師自己維護時段）只有分校主任與總部能設定，
 * 帳號清單來自 `GET /branch-users`。
 */
export function TeacherFormDialog({
  teacher,
  canLinkAccount,
  onClose,
}: {
  teacher: Teacher | null;
  canLinkAccount: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(teacher?.name ?? '');
  const [phone, setPhone] = useState(teacher?.phone ?? '');
  const [stageName, setStageName] = useState(teacher?.stageName ?? '');
  const [subject, setSubject] = useState(teacher?.subject ?? '');
  const [areaIds, setAreaIds] = useState<string[]>(teacher?.areaIds ?? []);
  const regions = useRegions();
  const [userId, setUserId] = useState(teacher?.userId ?? NONE);
  const [showErrors, setShowErrors] = useState(false);

  const users = useQuery({
    queryKey: ['branch-users', 'options'],
    queryFn: async () =>
      unwrap(await api.GET('/branch-users', { params: { query: { pageSize: 100 } } })).items,
    enabled: canLinkAccount,
  });

  const nameError = name.trim() ? null : '請輸入姓名';

  const save = useApiMutation({
    mutationFn: async () => {
      const linked = userId === NONE ? null : userId;
      if (teacher) {
        return unwrap(
          await api.PATCH('/teachers/{id}', {
            params: { path: { id: teacher.id } },
            body: {
              name: name.trim(),
              phone: phone.trim() || null,
              stageName: stageName.trim() || null,
              subject: subject.trim() || null,
              areaIds,
              ...(canLinkAccount ? { userId: linked } : {}),
            },
          }),
        );
      }
      return unwrap(
        await api.POST('/teachers', {
          body: {
            name: name.trim(),
            phone: phone.trim() || undefined,
            stageName: stageName.trim() || undefined,
            subject: subject.trim() || undefined,
            areaIds,
            userId: canLinkAccount && linked ? linked : undefined,
          },
        }),
      );
    },
    invalidate: [['teachers']],
    successMessage: teacher ? '已更新老師資料' : '已新增老師',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={teacher ? '編輯老師' : '新增老師'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!nameError) save.mutate();
      }}
    >
      <Field label="姓名" htmlFor="name" required error={showErrors ? nameError : null}>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-3 gap-4">
        <Field label="藝名" htmlFor="stageName">
          <Input id="stageName" value={stageName} onChange={(e) => setStageName(e.target.value)} />
        </Field>
        <Field label="學科" htmlFor="subject">
          <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="電話" htmlFor="phone">
          <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">可上課的縣市區</legend>
        {(regions.data ?? []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="w-10 text-sm text-muted-foreground">{r.name}</span>
            {r.areas.map((a) => (
              <div key={a.id} className="flex items-center gap-1.5">
                <Checkbox
                  id={`area-${a.id}`}
                  checked={areaIds.includes(a.id)}
                  onCheckedChange={(v) =>
                    setAreaIds((ids) =>
                      v === true ? [...ids, a.id] : ids.filter((x) => x !== a.id),
                    )
                  }
                />
                <Label htmlFor={`area-${a.id}`} className="font-normal">
                  {a.name}
                </Label>
              </div>
            ))}
          </div>
        ))}
        {regions.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            尚未設定區域與縣市區（總部在「組織」頁設定）
          </p>
        )}
      </fieldset>
      {canLinkAccount && (
        <Field label="登入帳號" htmlFor="userId" hint="老師要自己維護可授課時段時才需要">
          <Select value={userId} onValueChange={setUserId}>
            <SelectTrigger id="userId" className="w-full">
              <SelectValue placeholder={users.isPending ? '載入中…' : '不關聯'} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>不關聯</SelectItem>
              {(users.data ?? []).map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}（{u.email}）
                </SelectItem>
              ))}
              {teacher?.userId &&
                users.data &&
                !users.data.some((u) => u.id === teacher.userId) && (
                  <SelectItem value={teacher.userId}>目前關聯的帳號（其他分校）</SelectItem>
                )}
            </SelectContent>
          </Select>
        </Field>
      )}
    </FormDialog>
  );
}
