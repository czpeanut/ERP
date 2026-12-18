'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { OrderKindBadge, OrderStatusBadge } from '@/components/books/book-badges';
import { DataTable } from '@/components/common/data-table';
import { DownloadButton } from '@/components/common/download-button';
import { PageHeader } from '@/components/common/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { bookKeys, ORDER_STATUS_LABELS, type BookOrderStatus } from '@/lib/books';
import { formatDate, formatDateTime } from '@/lib/format';

const STATUSES = Object.keys(ORDER_STATUS_LABELS) as BookOrderStatus[];

/** 廠商的叫書單：確認並填預計送出日，送達後標記送達。 */
export default function VendorOrdersPage() {
  const [status, setStatus] = useState<BookOrderStatus | ''>('ORDERED');
  const query = status ? { status } : {};
  const orders = useQuery({
    queryKey: [...bookKeys.vendorOrders, status],
    queryFn: async () => unwrap(await api.GET('/vendor/orders', { params: { query } })),
  });

  return (
    <>
      <PageHeader
        title="叫書單"
        description="分校叫書後會通知你；請確認並填寫預計送出日，送達後標記「已送達」。"
        actions={
          <DownloadButton
            label="匯出 Excel"
            filename="叫書單.xlsx"
            fetchFile={() =>
              api.GET('/vendor/orders/export.xlsx', { params: { query }, parseAs: 'blob' })
            }
          />
        }
      />
      <div className="mb-4">
        <Select
          value={status || 'all'}
          onValueChange={(v) => setStatus(v === 'all' ? '' : (v as BookOrderStatus))}
        >
          <SelectTrigger className="w-40" aria-label="狀態">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部狀態</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DataTable
        aria-label="叫書單"
        rows={orders.data}
        rowKey={(o) => o.id}
        loading={orders.isPending}
        error={orders.error}
        empty="沒有叫書單"
        columns={[
          {
            header: '叫書時間',
            cell: (o) => (
              <Link href={`/vendor/orders/${o.id}`} className="hover:underline">
                {formatDateTime(o.createdAt)}
              </Link>
            ),
          },
          { header: '分校', cell: (o) => o.branchName },
          { header: '類型', cell: (o) => <OrderKindBadge kind={o.kind} /> },
          {
            header: '內容',
            cell: (o) => (
              <span className="text-sm">
                {o.lines.map((l) => `${l.title} × ${l.quantity}`).join('、')}
              </span>
            ),
          },
          { header: '總本數', align: 'right', cell: (o) => o.totalQuantity },
          { header: '狀態', cell: (o) => <OrderStatusBadge status={o.status} /> },
          {
            header: '預計送出',
            cell: (o) => (o.expectedDate ? formatDate(o.expectedDate) : '—'),
          },
        ]}
      />
    </>
  );
}
