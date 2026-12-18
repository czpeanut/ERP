'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { OrderDetail } from '@/components/books/order-detail';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { ErrorAlert } from '@/components/common/error-alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { bookKeys } from '@/lib/books';
import { todayTaipei } from '@/lib/dates';
import { useApiMutation } from '@/lib/use-api-mutation';

export default function VendorOrderPage() {
  const { id } = useParams<{ id: string }>();
  const [dialog, setDialog] = useState<'confirm' | 'deliver' | null>(null);
  const [date, setDate] = useState(todayTaipei());
  const order = useQuery({
    queryKey: [...bookKeys.vendorOrders, id],
    queryFn: async () => unwrap(await api.GET('/vendor/orders/{id}', { params: { path: { id } } })),
  });
  const confirm = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/vendor/orders/{id}/confirm', {
          params: { path: { id } },
          body: { expectedDate: date },
        }),
      ),
    invalidate: [bookKeys.vendorOrders],
    successMessage: '已確認，分校會收到通知',
    toastOnError: false,
    onSuccess: () => setDialog(null),
  });
  const deliver = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/vendor/orders/{id}/deliver', {
          params: { path: { id } },
          body: { deliveredOn: date },
        }),
      ),
    invalidate: [bookKeys.vendorOrders],
    successMessage: '已標記送達',
    toastOnError: false,
    onSuccess: () => setDialog(null),
  });

  if (order.isPending) return <PageLoading />;
  if (order.error) return <ErrorAlert error={order.error} />;
  const o = order.data;
  const mutation = dialog === 'deliver' ? deliver : confirm;

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link href="/vendor">
          <ArrowLeft className="size-4" />
          叫書單
        </Link>
      </Button>
      <PageHeader
        title={`${o.branchName} 的叫書單`}
        actions={
          <>
            {o.status === 'ORDERED' && (
              <Button
                onClick={() => {
                  setDate(todayTaipei());
                  setDialog('confirm');
                }}
              >
                確認並填寫預計送出日
              </Button>
            )}
            {o.status === 'IN_PRODUCTION' && (
              <Button
                onClick={() => {
                  setDate(todayTaipei());
                  setDialog('deliver');
                }}
              >
                標記已送達
              </Button>
            )}
          </>
        }
      />
      <OrderDetail order={o} />
      <FormDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && setDialog(null)}
        title={dialog === 'deliver' ? '標記已送達' : '確認叫書單'}
        description={
          dialog === 'deliver'
            ? '送達後分校書庫會自動記錄進書數量。'
            : '確認後狀態改為「製作中」，分校會收到通知。'
        }
        submitLabel={dialog === 'deliver' ? '標記送達' : '確認'}
        submitting={mutation.isPending}
        error={mutation.error}
        onSubmit={() => mutation.mutate()}
      >
        <Field label={dialog === 'deliver' ? '送達日' : '預計送出日'} htmlFor="order-date" required>
          <Input
            id="order-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </Field>
      </FormDialog>
    </>
  );
}
