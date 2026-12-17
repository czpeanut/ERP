'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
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
import { TeacherFormDialog } from './teacher-form-dialog';

type Teacher = components['schemas']['TeacherDto'];

const PAGE_SIZE = 20;

export default function TeachersPage() {
  const user = useCurrentUser();
  const { current } = useBranch();
  const canEdit = canAccess(user, current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const canLinkAccount = canAccess(user, current.id, { roles: ['BRANCH_MANAGER'] });
  const { page, values, update } = useListParams(['q', 'inactive'] as const);
  const includeInactive = values.inactive === '1';
  const [editing, setEditing] = useState<Teacher | 'new' | null>(null);

  const query = useQuery({
    queryKey: ['teachers', { page, q: values.q, includeInactive }],
    queryFn: async () =>
      unwrap(
        await api.GET('/teachers', {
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
    mutationFn: async (t: Teacher) =>
      unwrap(
        await api.PATCH('/teachers/{id}', {
          params: { path: { id: t.id } },
          body: { active: !t.active },
        }),
      ),
    invalidate: [['teachers']],
    successMessage: (t) => (t.active ? `已啟用 ${t.name}` : `已停用 ${t.name}`),
  });

  return (
    <>
      <PageHeader
        title="老師"
        description="老師資料全公司共用；可在多個分校授課，衝突檢查跨所有分校。"
        actions={
          canEdit && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" />
              新增老師
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <SearchInput value={values.q} onChange={(q) => update({ q })} placeholder="搜尋姓名" />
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
        aria-label="老師列表"
        rows={query.data?.items}
        rowKey={(t) => t.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有老師"
        columns={[
          {
            header: '姓名',
            cell: (t) => (t.stageName ? `${t.name}（${t.stageName}）` : t.name),
          },
          { header: '學科', cell: (t) => t.subject ?? '—' },
          {
            header: '團隊',
            cell: (t) =>
              t.teams.length === 0
                ? '—'
                : t.teams.map((m) => (m.isPrimary ? m.name : `${m.name}（兼）`)).join('、'),
          },
          { header: '電話', cell: (t) => t.phone ?? '—' },
          { header: '登入帳號', cell: (t) => (t.userId ? '已關聯' : '—') },
          { header: '狀態', cell: (t) => <ActiveBadge active={t.active} /> },
          {
            header: <span className="sr-only">操作</span>,
            align: 'right',
            cell: (t) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/availability?teacher=${t.id}`}>可授課時段</Link>
                </Button>
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/timetable?mode=teacher&id=${t.id}`}>課表</Link>
                </Button>
                {canEdit && (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(t)}>
                      編輯
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={toggleActive.isPending}
                      onClick={() => toggleActive.mutate(t)}
                    >
                      {t.active ? '停用' : '啟用'}
                    </Button>
                  </>
                )}
              </div>
            ),
          },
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
        <TeacherFormDialog
          teacher={editing === 'new' ? null : editing}
          canLinkAccount={canLinkAccount}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
