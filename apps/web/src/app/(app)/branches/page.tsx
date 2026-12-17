'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { ErrorAlert } from '@/components/common/error-alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useListParams } from '@/lib/use-list-params';
import { BranchFormDialog } from './branch-form-dialog';

const PAGE_SIZE = 20;

/** 分校管理（總部）。各分校自己的設定（交通緩衝、繳費期限）由分校主任在首頁修改。 */
export default function BranchesPage() {
  const { page, values, update } = useListParams(['q', 'inactive'] as const);
  const includeInactive = values.inactive === '1';
  const [editing, setEditing] = useState<string | 'new' | null>(null);

  const query = useQuery({
    queryKey: ['branches', { page, ...values }],
    queryFn: async () =>
      unwrap(
        await api.GET('/branches', {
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

  return (
    <>
      <PageHeader
        title="分校"
        description="分校代碼是收據字軌前綴，各分校收據各自連號。"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            新增分校
          </Button>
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
        aria-label="分校列表"
        rows={query.data?.items}
        rowKey={(b) => b.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有分校"
        columns={[
          { header: '代碼', cell: (b) => <span className="font-mono">{b.code}</span> },
          { header: '名稱', cell: (b) => b.name },
          { header: '縣市', cell: (b) => b.county },
          {
            header: <span className="sr-only">操作</span>,
            align: 'right',
            cell: (b) => (
              <Button variant="ghost" size="sm" onClick={() => setEditing(b.id)}>
                編輯
              </Button>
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
      {editing === 'new' && <BranchFormDialog branch={null} onClose={() => setEditing(null)} />}
      {editing && editing !== 'new' && <EditBranch id={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** 列表只有摘要，編輯前先取得完整資料（含地址、電話、啟用狀態）。 */
function EditBranch({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['branches', id],
    queryFn: async () => unwrap(await api.GET('/branches/{id}', { params: { path: { id } } })),
  });
  if (query.isError) return <ErrorAlert error={query.error} className="mt-3" />;
  if (!query.data) return null;
  return <BranchFormDialog branch={query.data} onClose={onClose} />;
}
