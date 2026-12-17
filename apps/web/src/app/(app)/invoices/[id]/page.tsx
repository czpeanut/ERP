'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, HandCoins } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { PaymentsTable } from '@/components/billing/payments-table';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { InvoiceStatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { INVOICE_LINE_KIND_LABELS } from '@/lib/labels';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 帳單明細：收款、作廢、收款紀錄（含收據與沖正）。 */
export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [voiding, setVoiding] = useState(false);
  const query = useQuery({
    queryKey: ['invoices', id],
    queryFn: async () => unwrap(await api.GET('/invoices/{id}', { params: { path: { id } } })),
  });

  if (query.isPending) return <PageLoading />;
  if (query.isError) {
    return (
      <>
        <BackLink />
        <ErrorAlert error={query.error} />
      </>
    );
  }
  const inv = query.data;
  const payable = inv.status !== 'VOID' && inv.balanceAmount > 0;

  return (
    <>
      <BackLink />
      <PageHeader
        title={`帳單 ${inv.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/students/${inv.student.id}/account`} className="hover:underline">
              {inv.student.name}（<span className="font-mono">{inv.student.code}</span>）
            </Link>
            <InvoiceStatusBadge status={inv.status} />
          </span>
        }
        actions={
          <>
            {inv.status !== 'VOID' && inv.paidAmount === 0 && (
              <Button variant="outline" onClick={() => setVoiding(true)}>
                作廢
              </Button>
            )}
            {payable && (
              <Button asChild>
                <Link href={`/payments/new?student=${inv.student.id}&invoice=${inv.id}`}>
                  <HandCoins className="size-4" />
                  收款
                </Link>
              </Button>
            )}
          </>
        }
      />
      <Card className="mb-6">
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
            <Info label="開立時間" value={formatDateTime(inv.issuedAt)} />
            <Info label="繳費期限" value={formatDate(inv.dueDate)} />
            <Info label="應收" value={formatMoney(inv.dueAmount)} />
            <Info label="已收" value={formatMoney(inv.paidAmount)} />
            <Info
              label="未付餘額"
              value={
                <span
                  className={inv.balanceAmount > 0 ? 'text-amber-700' : undefined}
                  data-testid="invoice-balance"
                >
                  {formatMoney(inv.balanceAmount)}
                </span>
              }
            />
          </dl>
          {inv.voidReason && (
            <p className="mt-4 text-sm text-muted-foreground">作廢原因：{inv.voidReason}</p>
          )}
        </CardContent>
      </Card>

      <h2 className="mb-3 text-lg font-semibold">明細</h2>
      <DataTable
        aria-label="帳單明細"
        rows={inv.lines}
        rowKey={(l) => l.id}
        columns={[
          { header: '類別', cell: (l) => INVOICE_LINE_KIND_LABELS[l.kind] },
          { header: '說明', cell: (l) => l.description },
          { header: '金額', align: 'right', cell: (l) => formatMoney(l.amount) },
        ]}
      />
      <p className="mt-2 text-right text-sm">
        合計 <span className="font-semibold tabular-nums">{formatMoney(inv.totalAmount)}</span>
      </p>

      <h2 className="mt-8 mb-3 text-lg font-semibold">收款紀錄</h2>
      <PaymentsTable filter={{ invoiceId: inv.id }} invoiceId={inv.id} />

      {voiding && (
        <VoidInvoiceDialog
          invoiceId={inv.id}
          number={inv.number}
          onClose={() => setVoiding(false)}
        />
      )}
    </>
  );
}

function VoidInvoiceDialog({
  invoiceId,
  number,
  onClose,
}: {
  invoiceId: string;
  number: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const voidInvoice = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/invoices/{id}/void', {
          params: { path: { id: invoiceId } },
          body: { reason: reason.trim() },
        }),
      ),
    invalidate: [['invoices']],
    successMessage: `已作廢帳單 ${number}`,
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`作廢帳單 ${number}`}
      description="作廢後帳單保留紀錄、不可復原；已有收款的帳單不能作廢。"
      submitLabel="確認作廢"
      submitting={voidInvoice.isPending}
      error={voidInvoice.error}
      onSubmit={() => {
        setShowErrors(true);
        if (reason.trim()) voidInvoice.mutate();
      }}
    >
      <Field
        label="作廢原因"
        htmlFor="voidReason"
        required
        error={showErrors && !reason.trim() ? '請填寫作廢原因' : null}
      >
        <Textarea
          id="voidReason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
        />
      </Field>
    </FormDialog>
  );
}

function BackLink() {
  return (
    <Link
      href="/invoices"
      className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      帳單列表
    </Link>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
    </div>
  );
}
