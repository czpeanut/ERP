'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { OrderDetail } from '@/components/books/order-detail';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { Button } from '@/components/ui/button';
import { bookKeys } from '@/lib/books';
import { useApiMutation } from '@/lib/use-api-mutation';

export default function BookOrderPage() {
  const { id } = useParams<{ id: string }>();
  const [cancelling, setCancelling] = useState(false);
  const order = useQuery({
    queryKey: bookKeys.order(id),
    queryFn: async () => unwrap(await api.GET('/book-orders/{id}', { params: { path: { id } } })),
  });
  const cancel = useApiMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/book-orders/{id}/cancel', { params: { path: { id } } })),
    invalidate: [bookKeys.orders, bookKeys.inventory],
    successMessage: '已取消叫書單，廠商會收到通知',
  });

  if (order.isPending) return <PageLoading />;
  if (order.error) return <ErrorAlert error={order.error} />;
  const o = order.data;

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link href="/book-orders">
          <ArrowLeft className="size-4" />
          叫書
        </Link>
      </Button>
      <PageHeader
        title={`${o.vendorName} 叫書單`}
        actions={
          o.status === 'ORDERED' && (
            <Button variant="outline" onClick={() => setCancelling(true)}>
              取消叫書單
            </Button>
          )
        }
      />
      <OrderDetail order={o} />
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="取消這張叫書單？"
        description="廠商尚未確認，取消後會通知廠商。"
        confirmLabel="取消叫書單"
        destructive
        onConfirm={() => cancel.mutate()}
      />
    </>
  );
}
