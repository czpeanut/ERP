'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import { useApiMutation } from '@/lib/use-api-mutation';

type Guardian = components['schemas']['GuardianDto'];

export function GuardianFormDialog({
  guardian,
  onClose,
}: {
  guardian: Guardian | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(guardian?.name ?? '');
  const [phone, setPhone] = useState(guardian?.phone ?? '');
  const [email, setEmail] = useState(guardian?.email ?? '');
  const [lineId, setLineId] = useState(guardian?.lineId ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const errors = {
    name: name.trim() ? null : '請輸入姓名',
    phone: phone.trim() ? null : '請輸入電話',
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        lineId: lineId.trim() || null,
      };
      return guardian
        ? unwrap(
            await api.PATCH('/guardians/{id}', { params: { path: { id: guardian.id } }, body }),
          )
        : unwrap(await api.POST('/guardians', { body }));
    },
    invalidate: [['guardians'], ['students']],
    successMessage: guardian ? '已更新家長資料' : '已新增家長',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={guardian ? '編輯家長' : '新增家長'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="姓名" htmlFor="name" required error={showErrors ? errors.name : null}>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="電話" htmlFor="phone" required error={showErrors ? errors.phone : null}>
          <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="LINE ID" htmlFor="lineId">
          <Input id="lineId" value={lineId} onChange={(e) => setLineId(e.target.value)} />
        </Field>
      </div>
    </FormDialog>
  );
}
