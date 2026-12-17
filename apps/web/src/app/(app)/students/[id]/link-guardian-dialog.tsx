'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { SearchInput } from '@/components/common/search-input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useApiMutation } from '@/lib/use-api-mutation';

type Guardian = components['schemas']['GuardianDto'];

/**
 * 連結家長：搜尋已建檔的家長（兄弟姊妹共用同一位家長），找不到再新增。
 */
export function LinkGuardianDialog({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Guardian | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const results = useQuery({
    queryKey: ['guardians', 'search', q],
    queryFn: async () => {
      // 數字開頭視為電話搜尋
      const byPhone = /^[\d-\s]+$/.test(q);
      return unwrap(
        await api.GET('/guardians', {
          params: { query: { pageSize: 8, ...(byPhone ? { phone: q } : { q }) } },
        }),
      ).items;
    },
    enabled: q.length > 0,
  });

  const errors = {
    guardian: picked || creating ? null : '請選擇或新增家長',
    name: creating && !name.trim() ? '請輸入姓名' : null,
    phone: creating && !phone.trim() ? '請輸入電話' : null,
    relation: relation.trim() ? null : '請輸入關係',
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const link = useApiMutation({
    mutationFn: async () => {
      const guardianId = creating
        ? unwrap(await api.POST('/guardians', { body: { name: name.trim(), phone: phone.trim() } }))
            .id
        : (picked as Guardian).id;
      return unwrap(
        await api.PUT('/students/{id}/guardians/{guardianId}', {
          params: { path: { id: studentId, guardianId } },
          body: { relation: relation.trim(), isPrimary },
        }),
      );
    },
    invalidate: [['students', studentId], ['guardians']],
    successMessage: '已連結家長',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="連結家長"
      submitting={link.isPending}
      error={link.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) link.mutate();
      }}
    >
      {creating ? (
        <div className="grid grid-cols-2 gap-4">
          <Field label="家長姓名" htmlFor="gName" required error={showErrors ? errors.name : null}>
            <Input id="gName" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="電話" htmlFor="gPhone" required error={showErrors ? errors.phone : null}>
            <Input id="gPhone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Button type="button" variant="link" className="px-0" onClick={() => setCreating(false)}>
            改為搜尋已建檔的家長
          </Button>
        </div>
      ) : picked ? (
        <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
          <span>
            {picked.name}・{picked.phone}
          </span>
          <button type="button" className="text-xs underline" onClick={() => setPicked(null)}>
            重新選擇
          </button>
        </div>
      ) : (
        <Field label="家長" htmlFor="g-search" required error={showErrors ? errors.guardian : null}>
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder="輸入姓名或電話搜尋"
            className="w-full"
          />
          {q && (
            <ul className="mt-2 rounded-md border text-sm" aria-label="家長搜尋結果">
              {(results.data ?? []).map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-muted"
                    onClick={() => setPicked(g)}
                  >
                    {g.name}・{g.phone}
                  </button>
                </li>
              ))}
              {results.data?.length === 0 && (
                <li className="px-3 py-2 text-muted-foreground">找不到符合的家長</li>
              )}
            </ul>
          )}
          <Button
            type="button"
            variant="link"
            className="px-0"
            onClick={() => (
              setCreating(true),
              setName(/^[\d-\s]+$/.test(q) ? '' : q),
              setPhone(/^[\d-\s]+$/.test(q) ? q : '')
            )}
          >
            找不到？新增家長
          </Button>
        </Field>
      )}
      <Field
        label="與學生的關係"
        htmlFor="relation"
        required
        error={showErrors ? errors.relation : null}
        hint="例如：父、母、祖母"
      >
        <Input id="relation" value={relation} onChange={(e) => setRelation(e.target.value)} />
      </Field>
      <div className="flex items-center gap-2">
        <Checkbox
          id="isPrimary"
          checked={isPrimary}
          onCheckedChange={(v) => setIsPrimary(v === true)}
        />
        <Label htmlFor="isPrimary">設為主要聯絡人</Label>
      </div>
    </FormDialog>
  );
}
