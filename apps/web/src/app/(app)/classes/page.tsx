'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { ClassStatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { formatDate } from '@/lib/format';
import { CLASS_STATUS_LABELS } from '@/lib/labels';
import { useListParams } from '@/lib/use-list-params';
import { ClassFormDialog } from './class-form-dialog';

type ClassStatus = components['schemas']['ClassStatus'];

const PAGE_SIZE = 20;
const ALL = 'ALL';

export default function ClassesPage() {
  const router = useRouter();
  const { current } = useBranch();
  const canEdit = canAccess(useCurrentUser(), current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const { page, values, update } = useListParams(['q', 'status'] as const);
  const status = (values.status || undefined) as ClassStatus | undefined;
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ['classes', { page, q: values.q, status }],
    queryFn: async () =>
      unwrap(
        await api.GET('/classes', {
          params: { query: { page, pageSize: PAGE_SIZE, q: values.q || undefined, status } },
        }),
      ),
  });

  return (
    <>
      <PageHeader
        title="班級"
        description={`${current.name}的班級`}
        actions={
          canEdit && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              新增班級
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          value={values.q}
          onChange={(q) => update({ q })}
          placeholder="搜尋代碼或名稱"
        />
        <Select
          value={status ?? ALL}
          onValueChange={(v) => update({ status: v === ALL ? null : v })}
        >
          <SelectTrigger className="w-36" aria-label="狀態">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>全部狀態</SelectItem>
            {(Object.keys(CLASS_STATUS_LABELS) as ClassStatus[]).map((s) => (
              <SelectItem key={s} value={s}>
                {CLASS_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DataTable
        aria-label="班級列表"
        rows={query.data?.items}
        rowKey={(c) => c.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有符合條件的班級"
        onRowClick={(c) => router.push(`/classes/${c.id}`)}
        columns={[
          {
            header: '班級',
            cell: (c) => (
              <Link
                href={`/classes/${c.id}`}
                className="hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="font-medium">{c.name}</span>
                <span className="ml-2 font-mono text-xs text-muted-foreground">{c.code}</span>
              </Link>
            ),
          },
          { header: '課程', cell: (c) => c.course.name },
          { header: '期間', cell: (c) => `${formatDate(c.termStart)} – ${formatDate(c.termEnd)}` },
          { header: '總堂數', align: 'right', cell: (c) => c.totalSessions },
          {
            header: '在讀／上限',
            align: 'right',
            cell: (c) => `${c.activeEnrollmentCount} / ${c.capacity}`,
          },
          { header: '狀態', cell: (c) => <ClassStatusBadge status={c.status} /> },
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
        <ClassFormDialog
          klass={null}
          onClose={() => setCreating(false)}
          onSaved={(c) => router.push(`/classes/${c.id}`)}
        />
      )}
    </>
  );
}
