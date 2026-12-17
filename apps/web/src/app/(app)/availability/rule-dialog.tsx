'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { minuteToTimeInput, timeInputToMinute } from '@/lib/calendar-time';
import { todayTaipei } from '@/lib/dates';
import { formatWeekday } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { OptionSelect } from '@/components/common/entity-selects';

type Rule = components['schemas']['AvailabilityRuleDto'];

export interface RuleDraft {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

/** 新增（draft）或編輯（rule）一筆每週固定時段。 */
export function RuleDialog({
  teacherId,
  branchName,
  rule,
  draft,
  onClose,
}: {
  teacherId: string;
  branchName: string;
  rule: Rule | null;
  draft: RuleDraft | null;
  onClose: () => void;
}) {
  const base = rule ?? draft;
  const [weekday, setWeekday] = useState(String(base?.weekday ?? 1));
  const [start, setStart] = useState(minuteToTimeInput(base?.startMinute ?? 1080));
  const [end, setEnd] = useState(minuteToTimeInput(base?.endMinute ?? 1260));
  const [effectiveFrom, setEffectiveFrom] = useState(rule?.effectiveFrom ?? todayTaipei());
  const [effectiveTo, setEffectiveTo] = useState(rule?.effectiveTo ?? '');
  const [branchOnly, setBranchOnly] = useState(rule ? rule.branchId !== null : false);
  const [showErrors, setShowErrors] = useState(false);

  const startMinute = timeInputToMinute(start);
  const endMinute = timeInputToMinute(end);
  const errors = {
    time:
      startMinute === null || endMinute === null
        ? '請輸入時間'
        : endMinute <= startMinute
          ? '結束時間必須晚於開始時間'
          : null,
    effectiveFrom: effectiveFrom ? null : '請選擇生效日',
    effectiveTo: effectiveTo && effectiveTo < effectiveFrom ? '結束日不能早於生效日' : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        weekday: Number.parseInt(weekday, 10),
        startMinute: startMinute as number,
        endMinute: endMinute as number,
        effectiveFrom,
        currentBranchOnly: branchOnly,
      };
      return rule
        ? unwrap(
            await api.PATCH('/teachers/{teacherId}/availability-rules/{ruleId}', {
              params: { path: { teacherId, ruleId: rule.id } },
              body: { ...body, effectiveTo: effectiveTo || null },
            }),
          )
        : unwrap(
            await api.POST('/teachers/{teacherId}/availability-rules', {
              params: { path: { teacherId } },
              body: { ...body, effectiveTo: effectiveTo || undefined },
            }),
          );
    },
    invalidate: [['availability', teacherId]],
    successMessage: rule ? '已更新時段' : '已新增時段',
    toastOnError: false,
    onSuccess: onClose,
  });

  const remove = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.DELETE('/teachers/{teacherId}/availability-rules/{ruleId}', {
          params: { path: { teacherId, ruleId: (rule as Rule).id } },
        }),
      ),
    invalidate: [['availability', teacherId]],
    successMessage: '已刪除時段',
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={rule ? '編輯每週時段' : '新增每週時段'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <Field label="星期" htmlFor="weekday" required>
        <OptionSelect
          id="weekday"
          value={weekday}
          onChange={setWeekday}
          options={[1, 2, 3, 4, 5, 6, 0].map((w) => ({ id: String(w), label: formatWeekday(w) }))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="開始" htmlFor="start" required error={showErrors ? errors.time : null}>
          <Input
            id="start"
            type="time"
            step={900}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </Field>
        <Field label="結束" htmlFor="end" required>
          <Input
            id="end"
            type="time"
            step={900}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
        <Field
          label="生效日"
          htmlFor="effectiveFrom"
          required
          error={showErrors ? errors.effectiveFrom : null}
        >
          <Input
            id="effectiveFrom"
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
          />
        </Field>
        <Field
          label="結束日"
          htmlFor="effectiveTo"
          hint="留空表示沒有結束日"
          error={showErrors ? errors.effectiveTo : null}
        >
          <Input
            id="effectiveTo"
            type="date"
            value={effectiveTo}
            onChange={(e) => setEffectiveTo(e.target.value)}
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id="branchOnly"
          checked={branchOnly}
          onCheckedChange={(v) => setBranchOnly(v === true)}
        />
        <Label htmlFor="branchOnly">只適用於{branchName}</Label>
      </div>
      {rule && (
        <Button
          type="button"
          variant="outline"
          className="text-destructive"
          disabled={remove.isPending}
          onClick={() => remove.mutate()}
        >
          刪除這個時段
        </Button>
      )}
    </FormDialog>
  );
}
