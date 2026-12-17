'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorAlert } from '@/components/common/error-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMoney } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { FeePlanDialog } from './fee-plan-dialog';

type Klass = components['schemas']['ClassDto'];
type FeePlan = components['schemas']['FeePlanDto'];

export function useFeePlans(classId: string) {
  return useQuery({
    queryKey: ['fee-plans', classId],
    queryFn: async () =>
      unwrap(await api.GET('/classes/{classId}/fee-plans', { params: { path: { classId } } })),
  });
}

/** 收費方案（按期）。報名時以「預設」方案自動開帳單；沒有方案就不能報名。 */
export function FeePlanSection({ klass, canEdit }: { klass: Klass; canEdit: boolean }) {
  const plans = useFeePlans(klass.id);
  const [editing, setEditing] = useState<FeePlan | 'new' | null>(null);
  const [deleting, setDeleting] = useState<FeePlan | null>(null);
  const editable = canEdit && klass.status !== 'CLOSED';

  const setDefault = useApiMutation({
    mutationFn: async (p: FeePlan) =>
      unwrap(await api.POST('/fee-plans/{id}/set-default', { params: { path: { id: p.id } } })),
    invalidate: [['fee-plans', klass.id]],
    successMessage: (p) => `已將「${p.name}」設為預設方案`,
  });

  const remove = useApiMutation({
    mutationFn: async (p: FeePlan) =>
      unwrap(await api.DELETE('/fee-plans/{id}', { params: { path: { id: p.id } } })),
    invalidate: [['fee-plans', klass.id]],
    successMessage: '已刪除收費方案',
  });

  return (
    <section className="mb-8" aria-labelledby="fee-plan-title">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="fee-plan-title" className="text-lg font-semibold">
          收費方案
        </h2>
        {editable && (
          <Button variant="outline" onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            新增方案
          </Button>
        )}
      </div>
      {plans.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : plans.isError ? (
        <ErrorAlert error={plans.error} />
      ) : plans.data.length === 0 ? (
        <p
          className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          data-testid="no-fee-plan"
        >
          還沒有收費方案，建立後才能報名。
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {plans.data.map((p) => (
            <Card key={p.id} data-testid="fee-plan">
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  {p.name}
                  {p.isDefault && <Badge>預設</Badge>}
                  {p.locked && <Badge variant="outline">已開帳單</Badge>}
                </CardTitle>
                <span className="font-semibold tabular-nums">{formatMoney(p.totalAmount)}</span>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-1 text-sm">
                  {p.items.map((i) => (
                    <li key={i.id} className="flex justify-between">
                      <span>
                        {i.name}
                        {i.prorate && (
                          <span className="ml-1 text-xs text-muted-foreground">（插班依比例）</span>
                        )}
                      </span>
                      <span className="tabular-nums">{formatMoney(i.amount)}</span>
                    </li>
                  ))}
                </ul>
                {editable && (
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setEditing(p)}>
                      編輯
                    </Button>
                    {!p.isDefault && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={setDefault.isPending}
                        onClick={() => setDefault.mutate(p)}
                      >
                        設為預設
                      </Button>
                    )}
                    {!p.locked && !p.isDefault && (
                      <Button variant="ghost" size="sm" onClick={() => setDeleting(p)}>
                        刪除
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {editing && (
        <FeePlanDialog
          classId={klass.id}
          plan={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="刪除收費方案"
        description={deleting ? `刪除「${deleting.name}」？` : undefined}
        confirmLabel="刪除"
        destructive
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </section>
  );
}
