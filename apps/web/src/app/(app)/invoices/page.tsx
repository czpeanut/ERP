'use client';

import { useQuery } from '@tanstack/react-query';
import { HandCoins } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { PageHeader } from '@/components/common/page-header';
import { PaginationBar } from '@/components/common/pagination-bar';
import { SearchInput } from '@/components/common/search-input';
import { InvoiceStatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { todayTaipei } from '@/lib/dates';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { INVOICE_STATUS_LABELS } from '@/lib/labels';
import { useListParams } from '@/lib/use-list-params';

type InvoiceStatus = components['schemas']['InvoiceStatus'];

const PAGE_SIZE = 20;

export default function InvoicesPage() {
  const router = useRouter();
  const { page, values, update } = useListParams(['q', 'status'] as const);
  const status = (values.status || undefined) as InvoiceStatus | undefined;
  const today = todayTaipei();

  const query = useQuery({
    queryKey: ['invoices', { page, q: values.q, status }],
    queryFn: async () =>
      unwrap(
        await api.GET('/invoices', {
          params: { query: { page, pageSize: PAGE_SIZE, q: values.q || undefined, status } },
        }),
      ),
  });

  return (
    <>
      <PageHeader
        title="帳單"
        description="報名時自動開立；收款可一次沖多張帳單。"
        actions={
          <Button asChild>
            <Link href="/payments/new">
              <HandCoins className="size-4" />
              收款
            </Link>
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          value={values.q}
          onChange={(q) => update({ q })}
          placeholder="搜尋帳單號碼"
          className="w-72"
        />
        <OptionSelect
          aria-label="狀態"
          className="w-36"
          value={values.status}
          onChange={(v) => update({ status: v })}
          allowNone
          noneLabel="全部狀態"
          options={(Object.keys(INVOICE_STATUS_LABELS) as InvoiceStatus[]).map((s) => ({
            id: s,
            label: INVOICE_STATUS_LABELS[s],
          }))}
        />
      </div>
      <DataTable
        aria-label="帳單列表"
        rows={query.data?.items}
        rowKey={(i) => i.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有符合條件的帳單"
        onRowClick={(i) => router.push(`/invoices/${i.id}`)}
        columns={[
          {
            header: '帳單號碼',
            cell: (i) => (
              <Link
                href={`/invoices/${i.id}`}
                className="font-mono hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {i.number}
              </Link>
            ),
          },
          {
            header: '學生',
            cell: (i) => (
              <>
                {i.student.name}
                <span className="ml-1 font-mono text-xs text-muted-foreground">
                  {i.student.code}
                </span>
              </>
            ),
          },
          { header: '開立', cell: (i) => formatDateTime(i.issuedAt) },
          {
            header: '繳費期限',
            cell: (i) => (
              <span
                className={
                  i.balanceAmount > 0 && i.dueDate < today
                    ? 'font-medium text-destructive'
                    : undefined
                }
              >
                {formatDate(i.dueDate)}
                {i.balanceAmount > 0 && i.dueDate < today && '（逾期）'}
              </span>
            ),
          },
          { header: '應收', align: 'right', cell: (i) => formatMoney(i.dueAmount) },
          { header: '已收', align: 'right', cell: (i) => formatMoney(i.paidAmount) },
          {
            header: '未付',
            align: 'right',
            cell: (i) => (
              <span className={i.balanceAmount > 0 ? 'font-medium text-amber-700' : undefined}>
                {formatMoney(i.balanceAmount)}
              </span>
            ),
          },
          { header: '狀態', cell: (i) => <InvoiceStatusBadge status={i.status} /> },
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
    </>
  );
}
