'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { useApiMutation } from '@/lib/use-api-mutation';
import { useListParams } from '@/lib/use-list-params';
import { ClassroomFormDialog } from './classroom-form-dialog';

type Classroom = components['schemas']['ClassroomDto'];

const PAGE_SIZE = 20;

export default function ClassroomsPage() {
  const { current } = useBranch();
  const canEdit = canAccess(useCurrentUser(), current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const { page, values, update } = useListParams(['q', 'inactive'] as const);
  const includeInactive = values.inactive === '1';
  const [editing, setEditing] = useState<Classroom | 'new' | null>(null);

  const query = useQuery({
    queryKey: ['classrooms', { page, q: values.q, includeInactive }],
    queryFn: async () =>
      unwrap(
        await api.GET('/classrooms', {
          params: {
            query: {
              page,
              pageSize: PAGE_SIZE,
              q: values.q || undefined,
              active: includeInactive ? false : undefined,
            },
          },
        }),
      ),
  });

  const toggleActive = useApiMutation({
    mutationFn: async (room: Classroom) =>
      unwrap(
        await api.PATCH('/classrooms/{id}', {
          params: { path: { id: room.id } },
          body: { active: !room.active },
        }),
      ),
    invalidate: [['classrooms']],
    successMessage: (r) => (r.active ? `已啟用 ${r.name}` : `已停用 ${r.name}`),
  });

  return (
    <>
      <PageHeader
        title="教室"
        description={`${current.name}的教室；停用後不能再排課。`}
        actions={
          canEdit && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" />
              新增教室
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <SearchInput value={values.q} onChange={(q) => update({ q })} placeholder="搜尋名稱" />
        <div className="flex items-center gap-2">
          <Checkbox
            id="include-inactive"
            checked={includeInactive}
            onCheckedChange={(v) => update({ inactive: v === true ? '1' : null })}
          />
          <Label htmlFor="include-inactive">包含已停用</Label>
        </div>
      </div>
      <DataTable
        aria-label="教室列表"
        rows={query.data?.items}
        rowKey={(r) => r.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有教室"
        columns={[
          { header: '名稱', cell: (r) => r.name },
          { header: '容納人數', align: 'right', cell: (r) => r.capacity },
          { header: '狀態', cell: (r) => <ActiveBadge active={r.active} /> },
          ...(canEdit
            ? [
                {
                  header: <span className="sr-only">操作</span>,
                  align: 'right' as const,
                  cell: (r: Classroom) => (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(r)}>
                        編輯
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={toggleActive.isPending}
                        onClick={() => toggleActive.mutate(r)}
                      >
                        {r.active ? '停用' : '啟用'}
                      </Button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
      {query.data && (
        <PaginationBar
          page={query.data.page}
          pageSize={query.data.pageSize}
          total={query.data.total}
          onPageChange={(p) => update({ page: p })}
        />
      )}
      {editing && (
        <ClassroomFormDialog
          classroom={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
