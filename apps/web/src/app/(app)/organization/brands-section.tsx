'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { orgKeys, useBrands, type Brand } from '@/lib/organization';
import { useApiMutation } from '@/lib/use-api-mutation';

export function BrandsSection() {
  const brands = useBrands();
  const [editing, setEditing] = useState<Brand | 'new' | null>(null);
  const toggle = useApiMutation({
    mutationFn: async (b: Brand) =>
      unwrap(
        await api.PATCH('/brands/{id}', {
          params: { path: { id: b.id } },
          body: { active: !b.active },
        }),
      ),
    invalidate: [orgKeys.brands],
    successMessage: (b) => (b.active ? '已啟用品牌' : '已停用品牌'),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>品牌</CardTitle>
        <CardAction>
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            新增品牌
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <DataTable
          aria-label="品牌列表"
          rows={brands.data}
          rowKey={(b) => b.id}
          loading={brands.isPending}
          error={brands.error}
          empty="尚未設定品牌"
          columns={[
            { header: '名稱', cell: (b) => b.name },
            { header: '狀態', cell: (b) => <ActiveBadge active={b.active} /> },
            {
              header: <span className="sr-only">操作</span>,
              align: 'right',
              cell: (b) => (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(b)}>
                    改名
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(b)}
                  >
                    {b.active ? '停用' : '啟用'}
                  </Button>
                </>
              ),
            },
          ]}
        />
      </CardContent>
      {editing && (
        <BrandDialog brand={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </Card>
  );
}

function BrandDialog({ brand, onClose }: { brand: Brand | null; onClose: () => void }) {
  const [name, setName] = useState(brand?.name ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const error = name.trim() ? null : '請輸入名稱';
  const save = useApiMutation({
    mutationFn: async () =>
      brand
        ? unwrap(
            await api.PATCH('/brands/{id}', {
              params: { path: { id: brand.id } },
              body: { name: name.trim() },
            }),
          )
        : unwrap(await api.POST('/brands', { body: { name: name.trim() } })),
    invalidate: [orgKeys.brands],
    successMessage: brand ? '已更新品牌' : '已新增品牌',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={brand ? '品牌改名' : '新增品牌'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!error) save.mutate();
      }}
    >
      <Field label="名稱" htmlFor="brand-name" required error={showErrors ? error : null}>
        <Input id="brand-name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
