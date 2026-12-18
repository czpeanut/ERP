'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { TermSelect } from '@/components/books/term-select';
import { DataTable } from '@/components/common/data-table';
import { DownloadButton } from '@/components/common/download-button';
import { PageHeader } from '@/components/common/page-header';
import { currentTerm } from '@/lib/books';

/** 書務統計（總部）：各分校每學期的叫書、補書、發書量。 */
export default function BookStatsPage() {
  const [term, setTerm] = useState(currentTerm());
  const stats = useQuery({
    queryKey: ['books', 'stats', term],
    queryFn: async () => unwrap(await api.GET('/book-stats', { params: { query: { term } } })),
  });

  return (
    <>
      <PageHeader
        title="書務統計"
        description="叫書與補書只計已送達的單；發書已扣除學生退回。"
        actions={
          <DownloadButton
            label="匯出 Excel"
            filename={`書務統計-${term}.xlsx`}
            fetchFile={() =>
              api.GET('/book-stats/export.xlsx', { params: { query: { term } }, parseAs: 'blob' })
            }
          />
        }
      />
      <div className="mb-4">
        <TermSelect value={term} onChange={setTerm} />
      </div>
      <DataTable
        aria-label="書務統計"
        rows={stats.data}
        rowKey={(r) => `${r.branchId}:${r.bookId}`}
        loading={stats.isPending}
        error={stats.error}
        empty="這個學期還沒有資料"
        columns={[
          { header: '分校', cell: (r) => r.branchName },
          { header: '團隊', cell: (r) => r.teamName },
          { header: '年級', cell: (r) => `${r.grade} 年級` },
          { header: '書名', cell: (r) => r.title },
          { header: '叫書', align: 'right', cell: (r) => r.initial },
          { header: '補書', align: 'right', cell: (r) => r.restock },
          { header: '發書', align: 'right', cell: (r) => r.issued },
        ]}
      />
    </>
  );
}
