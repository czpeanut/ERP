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

type Setting = components['schemas']['BranchSettingDto'];

/** 目前分校的設定（分校主任）。 */
export function BranchSettingDialog({
  branchName,
  setting,
  onClose,
}: {
  branchName: string;
  setting: Setting;
  onClose: () => void;
}) {
  const [buffer, setBuffer] = useState(String(setting.travelBufferMinutes));
  const [dueDays, setDueDays] = useState(String(setting.invoiceDueDays));
  const [showErrors, setShowErrors] = useState(false);
  const b = parseIntegerInput(buffer);
  const d = parseIntegerInput(dueDays);
  const errors = {
    buffer: checkInteger(b, '交通緩衝', { required: true, min: 0, max: 600 }),
    dueDays: checkInteger(d, '繳費期限', { required: true, min: 0, max: 365 }),
  };
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.PATCH('/branches/current/setting', {
          body: { travelBufferMinutes: b as number, invoiceDueDays: d as number },
        }),
      ),
    invalidate: [['branches']],
    successMessage: '已更新分校設定',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${branchName}設定`}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!errors.buffer && !errors.dueDays) save.mutate();
      }}
    >
      <Field
        label="跨分校交通緩衝（分鐘）"
        htmlFor="buffer"
        required
        error={showErrors ? errors.buffer : null}
        hint="老師同一天在不同分校上課，兩堂之間至少間隔的時間"
      >
        <Input
          id="buffer"
          inputMode="numeric"
          value={buffer}
          onChange={(e) => setBuffer(e.target.value)}
        />
      </Field>
      <Field
        label="帳單繳費期限（天）"
        htmlFor="dueDays"
        required
        error={showErrors ? errors.dueDays : null}
        hint="報名自動開立帳單時，繳費期限為開立日加上這個天數"
      >
        <Input
          id="dueDays"
          inputMode="numeric"
          value={dueDays}
          onChange={(e) => setDueDays(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
