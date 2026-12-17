'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { InvoiceStatusBadge } from '@/components/common/status-badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { INVOICE_LINE_KIND_LABELS } from '@/lib/labels';

/** 帳單明細（唯讀）。收款、作廢、收據在 #23 加入。 */
export default function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['invoices', id],
    queryFn: async () => unwrap(await api.GET('/invoices/{id}', { params: { path: { id } } })),
  });

  if (query.isPending) return <PageLoading />;
  if (query.isError) return <ErrorAlert error={query.error} />;
  const inv = query.data;

  return (
    <>
      <PageHeader
        title={`帳單 ${inv.number}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {inv.student.name}（<span className="font-mono">{inv.student.code}</span>）
            <InvoiceStatusBadge status={inv.status} />
          </span>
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
    </>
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
