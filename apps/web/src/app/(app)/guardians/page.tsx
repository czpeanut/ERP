'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/lib/use-list-params';
import { GuardianFormDialog } from './guardian-form-dialog';

const PAGE_SIZE = 20;

/** 家長／緊急聯絡人。一位家長可對應多位學生（兄弟姊妹）。 */
export default function GuardiansPage() {
  const router = useRouter();
  const { page, values, update } = useListParams(['q', 'phone'] as const);
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ['guardians', { page, ...values }],
    queryFn: async () =>
      unwrap(
        await api.GET('/guardians', {
          params: {
            query: {
              page,
              pageSize: PAGE_SIZE,
              q: values.q || undefined,
              phone: values.phone || undefined,
            },
          },
        }),
      ),
  });

  return (
    <>
      <PageHeader
        title="家長"
        description="一位家長可對應多位學生，方便兄弟姊妹合併繳費。"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            新增家長
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput value={values.q} onChange={(q) => update({ q })} placeholder="搜尋姓名" />
        <SearchInput
          value={values.phone}
          onChange={(phone) => update({ phone })}
          placeholder="電話"
          className="w-48"
        />
      </div>
      <DataTable
        aria-label="家長列表"
        rows={query.data?.items}
        rowKey={(g) => g.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有符合條件的家長"
        onRowClick={(g) => router.push(`/guardians/${g.id}`)}
        columns={[
          { header: '姓名', cell: (g) => g.name },
          { header: '電話', cell: (g) => g.phone },
          { header: 'Email', cell: (g) => g.email ?? '—' },
          { header: 'LINE', cell: (g) => g.lineId ?? '—' },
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
      {creating && <GuardianFormDialog guardian={null} onClose={() => setCreating(false)} />}
    </>
  );
}
