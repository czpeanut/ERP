'use client';

import type { EnrollmentStatus } from '@erp/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { ENROLLMENT_STATUS_LABELS } from '@/lib/labels';
import { useListParams } from '@/lib/use-list-params';
import { StudentFormDialog } from './student-form-dialog';

const PAGE_SIZE = 20;

/** 學生資料全公司共用；「報名狀態」篩選只看目前分校的報名。 */
export default function StudentsPage() {
  const router = useRouter();
  const { page, values, update } = useListParams(['q', 'phone', 'inactive', 'enrollment'] as const);
  const includeInactive = values.inactive === '1';
  const enrollmentStatus = (values.enrollment || undefined) as EnrollmentStatus | undefined;
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ['students', { page, ...values }],
    queryFn: async () =>
      unwrap(
        await api.GET('/students', {
          params: {
            query: {
              page,
              pageSize: PAGE_SIZE,
              q: values.q || undefined,
              phone: values.phone || undefined,
              active: includeInactive ? false : undefined,
              enrollmentStatus,
            },
          },
        }),
      ),
  });

  return (
    <>
      <PageHeader
        title="學生"
        description="學生資料全公司共用，同一位學生在不同分校報名不需重複建檔。"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            新增學生
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          value={values.q}
          onChange={(q) => update({ q })}
          placeholder="搜尋姓名或學號"
        />
        <SearchInput
          value={values.phone}
          onChange={(phone) => update({ phone })}
          placeholder="學生或家長電話"
          className="w-48"
        />
        <OptionSelect
          aria-label="本分校報名狀態"
          className="w-44"
          value={values.enrollment}
          onChange={(v) => update({ enrollment: v })}
          allowNone
          noneLabel="不限報名狀態"
          options={(Object.keys(ENROLLMENT_STATUS_LABELS) as EnrollmentStatus[]).map((s) => ({
            id: s,
            label: `本分校${ENROLLMENT_STATUS_LABELS[s]}`,
          }))}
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
        aria-label="學生列表"
        rows={query.data?.items}
        rowKey={(s) => s.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有符合條件的學生"
        onRowClick={(s) => router.push(`/students/${s.id}`)}
        columns={[
          {
            header: '學號',
            cell: (s) => (
              <Link
                href={`/students/${s.id}`}
                className="font-mono hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {s.code}
              </Link>
            ),
          },
          { header: '姓名', cell: (s) => s.name },
          { header: '學校', cell: (s) => s.school ?? '—' },
          { header: '年級', cell: (s) => s.grade ?? '—' },
          { header: '電話', cell: (s) => s.phone ?? '—' },
          { header: '狀態', cell: (s) => <ActiveBadge active={s.active} /> },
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
      {creating && (
        <StudentFormDialog
          student={null}
          onClose={() => setCreating(false)}
          onSaved={(s) => router.push(`/students/${s.id}`)}
        />
      )}
    </>
  );
}
