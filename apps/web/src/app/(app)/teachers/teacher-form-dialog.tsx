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
      <Field label="電話" htmlFor="phone">
        <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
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
