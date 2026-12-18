'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { OptionSelect } from '@/components/common/entity-selects';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { todayTaipei } from '@/lib/dates';
import { opsKeys, REPORT_PERIOD_LABELS, type ReportForm, type ReportPeriod } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 新增或修改回報表。修改時起始日與週期不能改（會影響歷史期別）。 */
export function ReportFormDialog({
  form,
  onClose,
}: {
  form: ReportForm | null;
  onClose: () => void;
}) {
  const targets = useQuery({
    queryKey: opsKeys.targets,
    queryFn: async () => unwrap(await api.GET('/tasks/targets')),
  });
  const [name, setName] = useState(form?.name ?? '');
  const [period, setPeriod] = useState<ReportPeriod>(form?.period ?? 'WEEKLY');
  const [startDate, setStartDate] = useState(form?.startDate ?? todayTaipei());
  const [items, setItems] = useState(
    form?.items.map((i) => ({
      id: i.id as string | undefined,
      label: i.label,
      unit: i.unit ?? '',
    })) ?? [{ id: undefined, label: '', unit: '人' }],
  );
  const [branchIds, setBranchIds] = useState<Set<string>>(new Set(form?.branches.map((b) => b.id)));
  const [active, setActive] = useState(form?.active ?? true);

  const save = useApiMutation({
    mutationFn: async () => {
      const cleanItems = items
        .filter((i) => i.label.trim())
        .map((i) => ({ id: i.id, label: i.label.trim(), unit: i.unit.trim() || null }));
      if (form) {
        return unwrap(
          await api.PATCH('/report-forms/{id}', {
            params: { path: { id: form.id } },
            body: { name: name.trim(), active, items: cleanItems, branchIds: [...branchIds] },
          }),
        );
      }
      return unwrap(
        await api.POST('/report-forms', {
          body: {
            name: name.trim(),
            period,
            startDate,
            items: cleanItems.map(({ label, unit }) => ({ label, unit })),
            branchIds: [...branchIds],
          },
        }),
      );
    },
    invalidate: [opsKeys.reportForms],
    successMessage: '已儲存',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={form ? '修改回報表' : '新增數據回報'}
      description="分校每期填寫，系統自動與上一期、去年同期比較。"
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => save.mutate()}
    >
      <Field label="名稱" htmlFor="rf-name" required>
        <Input id="rf-name" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="回報週期" htmlFor="rf-period">
          {form ? (
            <p className="text-sm">{REPORT_PERIOD_LABELS[period]}</p>
          ) : (
            <OptionSelect
              id="rf-period"
              value={period}
              onChange={(v) => setPeriod(v as ReportPeriod)}
              options={(['WEEKLY', 'MONTHLY'] as const).map((p) => ({
                id: p,
                label: REPORT_PERIOD_LABELS[p],
              }))}
            />
          )}
        </Field>
        <Field
          label="起始日"
          htmlFor="rf-start"
          hint={period === 'WEEKLY' ? '每 7 天一期' : '每月 1 日一期'}
        >
          {form ? (
            <p className="text-sm">{startDate}</p>
          ) : (
            <Input
              id="rf-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          )}
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">回報項目</legend>
        {items.map((it, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label={`項目 ${i + 1} 名稱`}
              placeholder="例如 新生人數"
              value={it.label}
              onChange={(e) =>
                setItems(items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
              }
            />
            <Input
              aria-label={`項目 ${i + 1} 單位`}
              placeholder="單位"
              className="w-20"
              value={it.unit}
              onChange={(e) =>
                setItems(items.map((x, j) => (j === i ? { ...x, unit: e.target.value } : x)))
              }
            />
            {items.length > 1 && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="移除這個項目"
                onClick={() => setItems(items.filter((_, j) => j !== i))}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setItems([...items, { id: undefined, label: '', unit: '' }])}
        >
          <Plus className="size-4" />
          新增項目
        </Button>
        {form && (
          <p className="text-xs text-muted-foreground">移除的項目會停用，已回報的數據保留。</p>
        )}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">回報的分校</legend>
        <div className="grid grid-cols-2 gap-2">
          {(targets.data?.branches ?? []).map((b) => (
            <div key={b.id} className="flex items-center gap-2">
              <Checkbox
                id={`rf-b-${b.id}`}
                checked={branchIds.has(b.id)}
                onCheckedChange={(c) => {
                  const next = new Set(branchIds);
                  if (c === true) next.add(b.id);
                  else next.delete(b.id);
                  setBranchIds(next);
                }}
              />
              <Label htmlFor={`rf-b-${b.id}`} className="font-normal">
                {b.name}
              </Label>
            </div>
          ))}
        </div>
      </fieldset>
      {form && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="rf-active"
            checked={active}
            onCheckedChange={(c) => setActive(c === true)}
          />
          <Label htmlFor="rf-active">啟用（停用後分校不再需要回報）</Label>
        </div>
      )}
    </FormDialog>
  );
}
