'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PlanStatusBadge } from '@/components/schedule-plans/plan-status-badge';
import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess, isHqAdmin } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { formatDateTime } from '@/lib/format';
import { planKeys } from '@/lib/schedule-plans';
import { ClosedSlotsSection } from './closed-slots-section';
import { PlanCreateDialog } from './plan-create-dialog';

/** 課表版本：一間分校一學期一份，依「排課中 → 班部校稿 → 團隊校稿 → 定稿」進行。 */
export default function SchedulePlansPage() {
  const user = useCurrentUser();
  const { current } = useBranch();
  const hq = isHqAdmin(user);
  const office = canAccess(user, current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const [creating, setCreating] = useState(false);
  const plans = useQuery({
    queryKey: planKeys.all,
    queryFn: async () => unwrap(await api.GET('/schedule-plans')),
  });

  return (
    <>
      <PageHeader
        title="課表版本"
        description="一學期一份課表：排課中 → 班部校稿 → 團隊校稿 → 定稿"
        actions={
          hq && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              新增版本
            </Button>
          )
        }
      />
      <DataTable
        aria-label="課表版本"
        rows={plans.data}
        rowKey={(p) => p.id}
        loading={plans.isPending}
        error={plans.error}
        empty={hq ? '還沒有課表版本，按「新增版本」開始排課' : '總部還沒有建立課表版本'}
        columns={[
          {
            header: '學期',
            cell: (p) => (
              <Link
                href={`/schedule-plans/${p.id}`}
                className="font-mono font-medium hover:underline"
              >
                {p.term}
              </Link>
            ),
          },
          {
            header: '名稱',
            cell: (p) => (
              <Link href={`/schedule-plans/${p.id}`} className="hover:underline">
                {p.name}
              </Link>
            ),
          },
          { header: '狀態', cell: (p) => <PlanStatusBadge status={p.status} /> },
          { header: '班級數', align: 'right', cell: (p) => p.classCount },
          {
            header: '定稿時間',
            cell: (p) => (p.finalizedAt ? formatDateTime(p.finalizedAt) : '—'),
          },
        ]}
      />
      <ClosedSlotsSection canEdit={office} />
      {creating && (
        <PlanCreateDialog
          branchId={current.id}
          branchName={current.name}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
