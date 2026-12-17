'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Textarea } from '@/components/ui/textarea';
import { useApiMutation } from '@/lib/use-api-mutation';

type Enrollment = components['schemas']['EnrollmentDto'];

export function WithdrawDialog({
  enrollment,
  onClose,
}: {
  enrollment: Enrollment;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const withdraw = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/enrollments/{id}/withdraw', {
          params: { path: { id: enrollment.id } },
          body: { reason: reason.trim() || undefined },
        }),
      ),
    invalidate: [['enrollments'], ['classes']],
    successMessage: `${enrollment.studentName} 已退班`,
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="退班"
      description={`${enrollment.studentName}（${enrollment.studentCode}）退出 ${enrollment.className}。退費需另外辦理。`}
      submitLabel="確認退班"
      submitting={withdraw.isPending}
      error={withdraw.error}
      onSubmit={() => withdraw.mutate()}
    >
      <Field label="退班原因" htmlFor="reason" hint="記錄在稽核日誌">
        <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
      </Field>
    </FormDialog>
  );
}
