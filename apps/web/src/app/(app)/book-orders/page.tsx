'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { OrderKindBadge, OrderStatusBadge } from '@/components/books/book-badges';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { bookKeys } from '@/lib/books';
import { formatDate, formatDateTime } from '@/lib/format';
import { OrderCreateDialog } from './order-create-dialog';

/** 叫書單：分校人員看全部，講師只看自己叫的。 */
export default function BookOrdersPage() {
  const [creating, setCreating] = useState(false);
  const orders = useQuery({
    queryKey: bookKeys.orders,
    queryFn: async () => unwrap(await api.GET('/book-orders')),
  });

  return (
    <>
      <PageHeader
        title="叫書"
        description="叫書、補書會通知廠商；廠商確認後會顯示預計送出日，送達後自動記入書庫。"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            叫書
          </Button>
        }
      />
      <DataTable
        aria-label="叫書單"
        rows={orders.data}
        rowKey={(o) => o.id}
        loading={orders.isPending}
        error={orders.error}
        empty="還沒有叫書單"
        columns={[
          {
            header: '叫書時間',
            cell: (o) => (
              <Link href={`/book-orders/${o.id}`} className="hover:underline">
                {formatDateTime(o.createdAt)}
              </Link>
            ),
          },
          { header: '類型', cell: (o) => <OrderKindBadge kind={o.kind} /> },
          { header: '廠商', cell: (o) => o.vendorName },
          {
            header: '內容',
            cell: (o) => (
              <span className="text-sm">
                {o.lines.map((l) => `${l.title} × ${l.quantity}`).join('、')}
              </span>
            ),
          },
          { header: '叫書人', cell: (o) => o.requestedByName },
          { header: '狀態', cell: (o) => <OrderStatusBadge status={o.status} /> },
          {
            header: '預計送出',
            cell: (o) => (o.expectedDate ? formatDate(o.expectedDate) : '—'),
          },
        ]}
      />
      {creating && <OrderCreateDialog onClose={() => setCreating(false)} />}
    </>
  );
}
