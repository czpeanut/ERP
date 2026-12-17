'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { OptionSelect } from '@/components/common/entity-selects';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { formatMoney } from '@/lib/format';
import { FEE_ITEM_KIND_LABELS } from '@/lib/labels';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';

type FeePlan = components['schemas']['FeePlanDto'];
type FeeItemKind = components['schemas']['FeeItemKind'];

interface ItemRow {
  key: number;
  kind: FeeItemKind;
  name: string;
  amount: string;
  prorate: boolean;
}

let nextKey = 1;
const row = (kind: FeeItemKind, name = FEE_ITEM_KIND_LABELS[kind], amount = ''): ItemRow => ({
  key: nextKey++,
  kind,
  name,
  amount,
  // 與後端預設一致：學費依比例，其他收全額
  prorate: kind === 'TUITION',
});

/**
 * 新增或編輯收費方案（按期收費）。已被帳單使用（locked）的方案只能改名稱；要改金額請新增方案。
 */
export function FeePlanDialog({
  classId,
  plan,
  onClose,
}: {
  classId: string;
  plan: FeePlan | null;
  onClose: () => void;
}) {
  const locked = plan?.locked ?? false;
  const [name, setName] = useState(plan?.name ?? '一般');
  const [rows, setRows] = useState<ItemRow[]>(() =>
    plan
      ? plan.items.map((i) => ({
          key: nextKey++,
          kind: i.kind,
          name: i.name,
          amount: String(i.amount),
          prorate: i.prorate,
        }))
      : [row('TUITION'), row('MATERIAL')],
  );
  const [showErrors, setShowErrors] = useState(false);

  const parsed = rows.map((r) => ({ ...r, value: parseIntegerInput(r.amount) }));
  const rowErrors = parsed.map((r) =>
    !r.name.trim() ? '請輸入項目名稱' : checkInteger(r.value, '金額', { required: true, min: 0 }),
  );
  const errors = {
    name: name.trim() ? null : '請輸入方案名稱',
    items: rows.length === 0 ? '至少要有一個收費項目' : null,
  };
  const hasErrors = !!errors.name || !!errors.items || rowErrors.some(Boolean);
  const total = parsed.reduce(
    (sum, r) => sum + (r.value && !Number.isNaN(r.value) ? r.value : 0),
    0,
  );

  const update = (key: number, patch: Partial<ItemRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = useApiMutation({
    mutationFn: async () => {
      const items = parsed.map((r) => ({
        kind: r.kind,
        name: r.name.trim(),
        amount: r.value as number,
        prorate: r.prorate,
      }));
      return plan
        ? unwrap(
            await api.PATCH('/fee-plans/{id}', {
              params: { path: { id: plan.id } },
              body: locked ? { name: name.trim() } : { name: name.trim(), items },
            }),
          )
        : unwrap(
            await api.POST('/classes/{classId}/fee-plans', {
              params: { path: { classId } },
              body: { name: name.trim(), items },
            }),
          );
    },
    invalidate: [['fee-plans', classId]],
    successMessage: plan ? '已更新收費方案' : '已新增收費方案',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={plan ? '編輯收費方案' : '新增收費方案'}
      description={
        locked
          ? '這個方案已被帳單使用，只能修改名稱；要調整金額請新增方案並設為預設。'
          : '金額為整期（整數元）。插班時勾選「依比例」的項目按剩餘堂數計算，四捨五入到元。'
      }
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <Field label="方案名稱" htmlFor="planName" required error={showErrors ? errors.name : null}>
        <Input id="planName" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="space-y-2" role="group" aria-label="收費項目">
        <div className="grid grid-cols-[7rem_1fr_7rem_4rem_2rem] gap-2 text-xs text-muted-foreground">
          <span>類別</span>
          <span>名稱</span>
          <span>整期金額</span>
          <span>依比例</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={r.key}>
            <div className="grid grid-cols-[7rem_1fr_7rem_4rem_2rem] items-center gap-2">
              <OptionSelect
                aria-label={`第 ${i + 1} 項類別`}
                value={r.kind}
                onChange={(v) => update(r.key, { kind: v as FeeItemKind })}
                options={(Object.keys(FEE_ITEM_KIND_LABELS) as FeeItemKind[]).map((k) => ({
                  id: k,
                  label: FEE_ITEM_KIND_LABELS[k],
                }))}
              />
              <Input
                aria-label={`第 ${i + 1} 項名稱`}
                value={r.name}
                disabled={locked}
                onChange={(e) => update(r.key, { name: e.target.value })}
              />
              <Input
                aria-label={`第 ${i + 1} 項金額`}
                inputMode="numeric"
                value={r.amount}
                disabled={locked}
                onChange={(e) => update(r.key, { amount: e.target.value })}
                className="text-right tabular-nums"
              />
              <div className="flex justify-center">
                <Checkbox
                  aria-label={`第 ${i + 1} 項依比例`}
                  checked={r.prorate}
                  disabled={locked}
                  onCheckedChange={(v) => update(r.key, { prorate: v === true })}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`刪除第 ${i + 1} 項`}
                disabled={locked}
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            {showErrors && rowErrors[i] && (
              <p className="mt-1 text-xs text-destructive" role="alert">
                第 {i + 1} 項：{rowErrors[i]}
              </p>
            )}
          </div>
        ))}
        {showErrors && errors.items && <p className="text-xs text-destructive">{errors.items}</p>}
        <div className="flex items-center justify-between">
          {!locked && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRows((rs) => [...rs, row('OTHER', '')])}
            >
              <Plus className="size-4" />
              新增項目
            </Button>
          )}
          <p className="ml-auto text-sm">
            整期合計 <span className="font-semibold tabular-nums">{formatMoney(total)}</span>
          </p>
        </div>
      </div>
    </FormDialog>
  );
}
