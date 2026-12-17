'use client';

import { useQuery } from '@tanstack/react-query';
import { HandCoins } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { PaymentsTable } from '@/components/billing/payments-table';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { InvoiceStatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { todayTaipei } from '@/lib/dates';
import { formatDate, formatMoney } from '@/lib/format';

/** 學生帳務：帳單列表、未付餘額、收款紀錄（目前分校）。 */
export default function StudentAccountPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const today = todayTaipei();

  const student = useQuery({
    queryKey: ['students', id],
    queryFn: async () => unwrap(await api.GET('/students/{id}', { params: { path: { id } } })),
  });
  const invoices = useQuery({
    queryKey: ['invoices', { studentId: id, all: true }],
    queryFn: async () =>
      unwrap(await api.GET('/invoices', { params: { query: { studentId: id, pageSize: 100 } } })),
  });

  if (student.isPending) return <PageLoading />;
  if (student.isError) return <ErrorAlert error={student.error} />;

  const items = invoices.data?.items ?? [];
  const live = items.filter((i) => i.status !== 'VOID');
  const balance = live.reduce((s, i) => s + i.balanceAmount, 0);
  const overdue = live
    .filter((i) => i.balanceAmount > 0 && i.dueDate < today)
    .reduce((s, i) => s + i.balanceAmount, 0);
  const due = live.reduce((s, i) => s + i.dueAmount, 0);
  const paid = live.reduce((s, i) => s + i.paidAmount, 0);

  return (
    <>
      <PageHeader
        title={`${student.data.name} 的帳務`}
        description={<span className="font-mono">{student.data.code}</span>}
        actions={
          <Button asChild>
            <Link href={`/payments/new?student=${id}`}>
              <HandCoins className="size-4" />
              收款
            </Link>
          </Button>
        }
      />
      <Card className="mb-6">
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <Info label="應收合計" value={formatMoney(due)} />
            <Info label="已收合計" value={formatMoney(paid)} />
            <Info
              label="未付餘額"
              value={
                <span
                  className={balance > 0 ? 'text-amber-700' : undefined}
                  data-testid="account-balance"
                >
                  {formatMoney(balance)}
                </span>
              }
            />
            <Info
              label="其中逾期"
              value={
                <span className={overdue > 0 ? 'text-destructive' : undefined}>
                  {formatMoney(overdue)}
                </span>
              }
            />
          </dl>
          {invoices.data && invoices.data.total > items.length && (
            <p className="mt-3 text-xs text-muted-foreground">
              只計算最近 {items.length} 張帳單（共 {invoices.data.total} 張）。
            </p>
          )}
        </CardContent>
      </Card>

      <h2 className="mb-3 text-lg font-semibold">帳單</h2>
      <DataTable
        aria-label="學生帳單"
        rows={invoices.data?.items}
        rowKey={(i) => i.id}
        loading={invoices.isPending}
        error={invoices.error}
        empty="沒有帳單"
        onRowClick={(i) => router.push(`/invoices/${i.id}`)}
        columns={[
          { header: '帳單號碼', cell: (i) => <span className="font-mono">{i.number}</span> },
          { header: '繳費期限', cell: (i) => formatDate(i.dueDate) },
          { header: '應收', align: 'right', cell: (i) => formatMoney(i.dueAmount) },
          { header: '已收', align: 'right', cell: (i) => formatMoney(i.paidAmount) },
          { header: '未付', align: 'right', cell: (i) => formatMoney(i.balanceAmount) },
          { header: '狀態', cell: (i) => <InvoiceStatusBadge status={i.status} /> },
        ]}
      />

      <h2 className="mt-8 mb-3 text-lg font-semibold">收款紀錄</h2>
      <PaymentsTable filter={{ studentId: id }} />
    </>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
