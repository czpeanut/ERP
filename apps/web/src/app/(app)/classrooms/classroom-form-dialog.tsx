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

type Classroom = components['schemas']['ClassroomDto'];

export function ClassroomFormDialog({
  classroom,
  onClose,
}: {
  classroom: Classroom | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(classroom?.name ?? '');
  const [capacity, setCapacity] = useState(classroom?.capacity.toString() ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const capacityValue = parseIntegerInput(capacity);
  const errors = {
    name: name.trim() ? null : '請輸入名稱',
    capacity: checkInteger(capacityValue, '容納人數', { required: true, min: 1 }),
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = { name: name.trim(), capacity: capacityValue as number };
      return classroom
        ? unwrap(
            await api.PATCH('/classrooms/{id}', { params: { path: { id: classroom.id } }, body }),
          )
        : unwrap(await api.POST('/classrooms', { body }));
    },
    invalidate: [['classrooms']],
    successMessage: classroom ? '已更新教室' : '已新增教室',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={classroom ? '編輯教室' : '新增教室'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <Field
        label="名稱"
        htmlFor="name"
        required
        error={showErrors ? errors.name : null}
        hint="分校內唯一，例如 A101"
      >
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field
        label="容納人數"
        htmlFor="capacity"
        required
        error={showErrors ? errors.capacity : null}
      >
        <Input
          id="capacity"
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
