'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import { planKeys } from '@/lib/schedule-plans';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 總部為分校建立一學期的課表版本。 */
export function PlanCreateDialog({
  branchId,
  branchName,
  onClose,
}: {
  branchId: string;
  branchName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [term, setTerm] = useState('');
  const [name, setName] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const errors = {
    term: !term.trim()
      ? '請輸入學期代碼'
      : !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(term.trim())
        ? '只能使用英數字與 -'
        : null,
    name: name.trim() ? null : '請輸入名稱',
  };
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/schedule-plans', {
          body: { branchId, term: term.trim(), name: name.trim() },
        }),
      ),
    invalidate: [planKeys.all],
    successMessage: '已建立課表版本',
    toastOnError: false,
    onSuccess: (plan) => router.push(`/schedule-plans/${plan.id}`),
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="新增課表版本"
      description={`${branchName}・一學期一份`}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!errors.term && !errors.name) save.mutate();
      }}
    >
      <Field
        label="學期代碼"
        htmlFor="term"
        required
        error={showErrors ? errors.term : null}
        hint="例如 2027S；同一分校不可重複"
      >
        <Input
          id="term"
          className="font-mono"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </Field>
      <Field label="名稱" htmlFor="planName" required error={showErrors ? errors.name : null}>
        <Input
          id="planName"
          placeholder="2027 春季課表"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
