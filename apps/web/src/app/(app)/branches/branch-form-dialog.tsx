'use client';

import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useBrands, useRegions } from '@/lib/organization';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';

type Branch = components['schemas']['BranchDto'];

const NONE = 'NONE';

/** 新增或編輯分校（總部）。分校代碼是收據字軌前綴，建立後不可修改。 */
export function BranchFormDialog({
  branch,
  onClose,
}: {
  branch: Branch | null;
  onClose: () => void;
}) {
  const [code, setCode] = useState(branch?.code ?? '');
  const [name, setName] = useState(branch?.name ?? '');
  const [county, setCounty] = useState(branch?.county ?? '');
  const [address, setAddress] = useState(branch?.address ?? '');
  const [phone, setPhone] = useState(branch?.phone ?? '');
  const [brandId, setBrandId] = useState(branch?.brand?.id ?? NONE);
  const [areaId, setAreaId] = useState(branch?.area?.id ?? NONE);
  const [email, setEmail] = useState(branch?.email ?? '');
  const [lineId, setLineId] = useState(branch?.lineId ?? '');
  const brands = useBrands();
  const regions = useRegions();
  const [active, setActive] = useState(branch?.active ?? true);
  const [buffer, setBuffer] = useState('30');
  const [dueDays, setDueDays] = useState('7');
  const [showErrors, setShowErrors] = useState(false);

  const bufferValue = parseIntegerInput(buffer);
  const dueValue = parseIntegerInput(dueDays);
  const errors = {
    code: branch
      ? null
      : !code.trim()
        ? '請輸入分校代碼'
        : !/^[A-Z0-9-]+$/.test(code.trim())
          ? '只能使用大寫英數字與 -'
          : null,
    name: name.trim() ? null : '請輸入名稱',
    county: county.trim() ? null : '請輸入縣市',
    email: !email.trim() || /^[^\s@]+@[^\s@]+$/.test(email.trim()) ? null : 'Email 格式不正確',
    buffer: branch
      ? null
      : checkInteger(bufferValue, '交通緩衝', { required: true, min: 0, max: 600 }),
    dueDays: branch
      ? null
      : checkInteger(dueValue, '繳費期限', { required: true, min: 0, max: 365 }),
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

  const save = useApiMutation({
    mutationFn: async () => {
      const base = {
        name: name.trim(),
        county: county.trim(),
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        brandId: brandId === NONE ? null : brandId,
        areaId: areaId === NONE ? null : areaId,
        email: email.trim() || null,
        lineId: lineId.trim() || null,
      };
      return branch
        ? unwrap(
            await api.PATCH('/branches/{id}', {
              params: { path: { id: branch.id } },
              body: { ...base, active },
            }),
          )
        : unwrap(
            await api.POST('/branches', {
              body: {
                ...base,
                code: code.trim(),
                setting: {
                  travelBufferMinutes: bufferValue as number,
                  invoiceDueDays: dueValue as number,
                },
              },
            }),
          );
    },
    invalidate: [['branches'], ['me', 'branches']],
    successMessage: branch ? '已更新分校' : '已新增分校',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={branch ? `編輯分校：${branch.name}` : '新增分校'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field
          label="分校代碼"
          htmlFor="code"
          required={!branch}
          error={err('code')}
          hint={branch ? '建立後不可修改' : '收據字軌前綴，例如 TPE-02'}
        >
          <Input
            id="code"
            value={code}
            disabled={!!branch}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className="font-mono"
          />
        </Field>
        <Field label="名稱" htmlFor="name" required error={err('name')}>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="縣市" htmlFor="county" required error={err('county')} hint="決定預設退費規則">
          <Input id="county" value={county} onChange={(e) => setCounty(e.target.value)} />
        </Field>
        <Field label="電話" htmlFor="phone">
          <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      </div>
      <Field label="地址" htmlFor="address">
        <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="品牌" htmlFor="brandId">
          <Select value={brandId} onValueChange={setBrandId}>
            <SelectTrigger id="brandId" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>未設定</SelectItem>
              {(brands.data ?? [])
                .filter((b) => b.active || b.id === branch?.brand?.id)
                .map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="縣市區" htmlFor="areaId" hint="排課與教務依縣市區分組">
          <Select value={areaId} onValueChange={setAreaId}>
            <SelectTrigger id="areaId" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>未設定</SelectItem>
              {(regions.data ?? []).flatMap((r) =>
                r.areas.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {r.name}／{a.name}
                  </SelectItem>
                )),
              )}
            </SelectContent>
          </Select>
        </Field>
        <Field label="聯絡信箱" htmlFor="email" error={err('email')}>
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="班主任 LINE ID" htmlFor="lineId">
          <Input id="lineId" value={lineId} onChange={(e) => setLineId(e.target.value)} />
        </Field>
      </div>
      {branch ? (
        <div className="flex items-center gap-2">
          <Checkbox id="active" checked={active} onCheckedChange={(v) => setActive(v === true)} />
          <Label htmlFor="active">啟用（停用後無法再被選為操作分校）</Label>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <Field label="跨分校交通緩衝（分鐘）" htmlFor="buffer" required error={err('buffer')}>
            <Input
              id="buffer"
              inputMode="numeric"
              value={buffer}
              onChange={(e) => setBuffer(e.target.value)}
            />
          </Field>
          <Field label="帳單繳費期限（天）" htmlFor="dueDays" required error={err('dueDays')}>
            <Input
              id="dueDays"
              inputMode="numeric"
              value={dueDays}
              onChange={(e) => setDueDays(e.target.value)}
            />
          </Field>
        </div>
      )}
    </FormDialog>
  );
}
