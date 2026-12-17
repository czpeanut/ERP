'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import { planKeys, type SchedulePlan } from '@/lib/schedule-plans';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 學年升級：國三、高三不複製，其餘年級 +1 並沿用排課規則，建立下一學年的版本。 */
export function UpgradeDialog({ plan, onClose }: { plan: SchedulePlan; onClose: () => void }) {
  const router = useRouter();
  const [term, setTerm] = useState('');
  const [name, setName] = useState('');
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const errors = {
    term: /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(term.trim()) ? null : '請輸入學期代碼（英數字與 -）',
    name: name.trim() ? null : '請輸入名稱',
    termStart: termStart ? null : '請選擇開班日',
    termEnd: !termEnd ? '請選擇結業日' : termEnd < termStart ? '結業日不能早於開班日' : null,
  };
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/schedule-plans/{id}/upgrade', {
          params: { path: { id: plan.id } },
          body: { term: term.trim(), name: name.trim(), termStart, termEnd },
        }),
      ),
    invalidate: [planKeys.all, ['classes']],
    successMessage: (r) =>
      `已建立 ${r.plan.term}：升級 ${r.copiedClasses} 班、畢業 ${r.graduatedClasses} 班${
        r.skippedClasses ? `、未設定年級未複製 ${r.skippedClasses} 班` : ''
      }${r.skippedRules ? `；${r.skippedRules} 條排課規則因老師或教室停用、不營業未複製` : ''}`,
    toastOnError: false,
    onSuccess: (r) => router.push(`/schedule-plans/${r.plan.id}`),
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="升級到下一學年"
      description="國三、高三的班級不複製；其餘班級年級 +1、沿用排課規則。新版本為排課中，可再調整。"
      submitLabel="升級"
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!Object.values(errors).some(Boolean)) save.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="新學期代碼" htmlFor="upTerm" required error={showErrors ? errors.term : null}>
          <Input
            id="upTerm"
            className="font-mono"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </Field>
        <Field label="名稱" htmlFor="upName" required error={showErrors ? errors.name : null}>
          <Input id="upName" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field
          label="開班日"
          htmlFor="upStart"
          required
          error={showErrors ? errors.termStart : null}
        >
          <Input
            id="upStart"
            type="date"
            value={termStart}
            onChange={(e) => setTermStart(e.target.value)}
          />
        </Field>
        <Field label="結業日" htmlFor="upEnd" required error={showErrors ? errors.termEnd : null}>
          <Input
            id="upEnd"
            type="date"
            value={termEnd}
            onChange={(e) => setTermEnd(e.target.value)}
          />
        </Field>
      </div>
    </FormDialog>
  );
}
