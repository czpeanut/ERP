'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { orgKeys, useRegions, type Area, type Region } from '@/lib/organization';
import { checkInteger, parseIntegerInput } from '@/lib/parse';
import { useApiMutation } from '@/lib/use-api-mutation';

type Editing =
  { kind: 'region'; region: Region | null } | { kind: 'area'; region: Region; area: Area | null };

/** 區域（北部、中部、南部）與其縣市區。 */
export function RegionsSection() {
  const regions = useRegions();
  const [editing, setEditing] = useState<Editing | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>區域與縣市區</CardTitle>
        <CardAction>
          <Button size="sm" onClick={() => setEditing({ kind: 'region', region: null })}>
            <Plus className="size-4" />
            新增區域
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {regions.isError && <ErrorAlert error={regions.error} />}
        {regions.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">尚未設定區域</p>
        )}
        {regions.data?.map((r) => (
          <div key={r.id} className="rounded-md border p-3">
            <div className="flex items-center gap-2">
              <span className="font-medium">{r.name}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditing({ kind: 'region', region: r })}
              >
                編輯
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto"
                onClick={() => setEditing({ kind: 'area', region: r, area: null })}
              >
                <Plus className="size-4" />
                縣市區
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {r.areas.length === 0 && (
                <span className="text-sm text-muted-foreground">尚無縣市區</span>
              )}
              {r.areas.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setEditing({ kind: 'area', region: r, area: a })}
                  title="編輯縣市區"
                >
                  <Badge variant="secondary">{a.name}</Badge>
                </button>
              ))}
            </div>
          </div>
        ))}
      </CardContent>
      {editing?.kind === 'region' && (
        <RegionDialog region={editing.region} onClose={() => setEditing(null)} />
      )}
      {editing?.kind === 'area' && (
        <AreaDialog
          region={editing.region}
          area={editing.area}
          regions={regions.data ?? []}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  );
}

function RegionDialog({ region, onClose }: { region: Region | null; onClose: () => void }) {
  const [name, setName] = useState(region?.name ?? '');
  const [sort, setSort] = useState(String(region?.sortOrder ?? 0));
  const [showErrors, setShowErrors] = useState(false);
  const sortValue = parseIntegerInput(sort);
  const errors = {
    name: name.trim() ? null : '請輸入名稱',
    sort: checkInteger(sortValue, '排序', { required: true, min: 0 }),
  };
  const save = useApiMutation({
    mutationFn: async () => {
      const body = { name: name.trim(), sortOrder: sortValue as number };
      return region
        ? unwrap(await api.PATCH('/regions/{id}', { params: { path: { id: region.id } }, body }))
        : unwrap(await api.POST('/regions', { body }));
    },
    invalidate: [orgKeys.regions],
    successMessage: region ? '已更新區域' : '已新增區域',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={region ? `編輯區域：${region.name}` : '新增區域'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!errors.name && !errors.sort) save.mutate();
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="名稱" htmlFor="region-name" required error={showErrors ? errors.name : null}>
          <Input id="region-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="排序" htmlFor="region-sort" error={showErrors ? errors.sort : null}>
          <Input
            id="region-sort"
            inputMode="numeric"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          />
        </Field>
      </div>
    </FormDialog>
  );
}

function AreaDialog({
  region,
  area,
  regions,
  onClose,
}: {
  region: Region;
  area: Area | null;
  regions: Region[];
  onClose: () => void;
}) {
  const [name, setName] = useState(area?.name ?? '');
  const [regionId, setRegionId] = useState(region.id);
  const [sort, setSort] = useState(String(area?.sortOrder ?? region.areas.length));
  const [showErrors, setShowErrors] = useState(false);
  const sortValue = parseIntegerInput(sort);
  const errors = {
    name: name.trim() ? null : '請輸入名稱',
    sort: checkInteger(sortValue, '排序', { required: true, min: 0 }),
  };
  const save = useApiMutation({
    mutationFn: async () => {
      const body = { regionId, name: name.trim(), sortOrder: sortValue as number };
      return area
        ? unwrap(await api.PATCH('/areas/{id}', { params: { path: { id: area.id } }, body }))
        : unwrap(await api.POST('/areas', { body }));
    },
    invalidate: [orgKeys.regions],
    successMessage: area ? '已更新縣市區' : '已新增縣市區',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={area ? `編輯縣市區：${area.name}` : `新增縣市區（${region.name}）`}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!errors.name && !errors.sort) save.mutate();
      }}
    >
      <div className="grid grid-cols-3 gap-4">
        <Field label="名稱" htmlFor="area-name" required error={showErrors ? errors.name : null}>
          <Input id="area-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="所屬區域" htmlFor="area-region">
          <select
            id="area-region"
            className="h-9 w-full rounded-md border bg-transparent px-2 text-sm"
            value={regionId}
            onChange={(e) => setRegionId(e.target.value)}
          >
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="排序" htmlFor="area-sort" error={showErrors ? errors.sort : null}>
          <Input
            id="area-sort"
            inputMode="numeric"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          />
        </Field>
      </div>
    </FormDialog>
  );
}
