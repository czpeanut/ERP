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
import { isHqAdmin } from '@/lib/auth/permissions';
import { formatMoney } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { useListParams } from '@/lib/use-list-params';
import { CourseFormDialog } from './course-form-dialog';

type Course = components['schemas']['CourseDto'];

const PAGE_SIZE = 20;

export default function CoursesPage() {
  const canEdit = isHqAdmin(useCurrentUser());
  const { page, values, update } = useListParams(['q', 'inactive'] as const);
  const includeInactive = values.inactive === '1';
  const [editing, setEditing] = useState<Course | 'new' | null>(null);

  const query = useQuery({
    queryKey: ['courses', { page, q: values.q, includeInactive }],
    queryFn: async () =>
      unwrap(
        await api.GET('/courses', {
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
    mutationFn: async (course: Course) =>
      unwrap(
        await api.PATCH('/courses/{id}', {
          params: { path: { id: course.id } },
          body: { active: !course.active },
        }),
      ),
    invalidate: [['courses']],
    successMessage: (c) => (c.active ? `已啟用 ${c.name}` : `已停用 ${c.name}`),
  });

  return (
    <>
      <PageHeader
        title="課程"
        description="課程由總部統一定義，各分校以課程開班。"
        actions={
          canEdit && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" />
              新增課程
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <SearchInput
          value={values.q}
          onChange={(q) => update({ q })}
          placeholder="搜尋代碼或名稱"
        />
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
        aria-label="課程列表"
        rows={query.data?.items}
        rowKey={(c) => c.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有符合條件的課程"
        columns={[
          { header: '代碼', cell: (c) => <span className="font-mono">{c.code}</span> },
          { header: '名稱', cell: (c) => c.name },
          { header: '科目', cell: (c) => c.subject },
          { header: '年級', cell: (c) => c.gradeLevel ?? '—' },
          {
            header: '預設鐘點費',
            align: 'right',
            cell: (c) => (c.defaultHourlyRate === null ? '—' : formatMoney(c.defaultHourlyRate)),
          },
          { header: '狀態', cell: (c) => <ActiveBadge active={c.active} /> },
          ...(canEdit
            ? [
                {
                  header: <span className="sr-only">操作</span>,
                  align: 'right' as const,
                  cell: (c: Course) => (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>
                        編輯
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={toggleActive.isPending}
                        onClick={() => toggleActive.mutate(c)}
                      >
                        {c.active ? '停用' : '啟用'}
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
        <CourseFormDialog
          course={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
