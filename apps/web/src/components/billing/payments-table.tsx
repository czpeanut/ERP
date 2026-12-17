'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { PaginationBar } from '@/components/common/pagination-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/labels';
import { ReceiptPdfButton } from './receipt-pdf-button';
import { ReversePaymentDialog } from './reverse-payment-dialog';

type Payment = components['schemas']['PaymentDto'];
type PaymentMethod = components['schemas']['PaymentMethod'];

export interface PaymentFilter {
  invoiceId?: string;
  studentId?: string;
  method?: PaymentMethod;
  businessDateFrom?: string;
  businessDateTo?: string;
}

const PAGE_SIZE = 20;

/** 收款紀錄：沖帳明細、收據（可列印 PDF）、沖正。 */
export function PaymentsTable({
  filter,
  invoiceId,
  showStudent,
}: {
  filter: PaymentFilter;
  /** 在帳單頁時，「沖帳」欄只顯示沖到這張帳單的金額 */
  invoiceId?: string;
  showStudent?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [reversing, setReversing] = useState<Payment | null>(null);

  const query = useQuery({
    queryKey: ['payments', { ...filter, page }],
    queryFn: async () =>
      unwrap(
        await api.GET('/payments', { params: { query: { ...filter, page, pageSize: PAGE_SIZE } } }),
      ),
  });

  return (
    <>
      <DataTable
        aria-label="收款紀錄"
        rows={query.data?.items}
        rowKey={(p) => p.id}
        loading={query.isPending}
        error={query.error}
        empty="沒有收款紀錄"
        columns={[
          {
            header: '營業日',
            cell: (p) => (
              <span title={`收款時間 ${formatDateTime(p.receivedAt)}`}>
                {formatDate(p.businessDate)}
              </span>
            ),
          },
          ...(showStudent
            ? [
                {
                  header: '學生',
                  cell: (p: Payment) => (
                    <Link href={`/students/${p.studentId}/account`} className="hover:underline">
                      學生帳務
                    </Link>
                  ),
                },
              ]
            : []),
          { header: '方式', cell: (p) => PAYMENT_METHOD_LABELS[p.method] },
          {
            header: '金額',
            align: 'right',
            cell: (p) => (
              <span className={p.amount < 0 ? 'text-destructive' : undefined}>
                {formatMoney(p.amount)}
              </span>
            ),
          },
          {
            header: invoiceId ? '沖到本帳單' : '沖帳',
            cell: (p) =>
              invoiceId ? (
                formatMoney(p.allocations.find((a) => a.invoiceId === invoiceId)?.amount ?? 0)
              ) : (
                <ul className="text-xs">
                  {p.allocations.map((a) => (
                    <li key={a.invoiceId}>
                      <Link href={`/invoices/${a.invoiceId}`} className="font-mono hover:underline">
                        {a.invoiceNumber}
                      </Link>{' '}
                      {formatMoney(a.amount)}
                    </li>
                  ))}
                  {p.unallocatedAmount !== 0 && <li>預收 {formatMoney(p.unallocatedAmount)}</li>}
                </ul>
              ),
          },
          {
            header: '收據',
            cell: (p) =>
              p.receipt ? (
                <div className="flex items-center gap-2">
                  <span className={p.receipt.voidedAt ? 'font-mono line-through' : 'font-mono'}>
                    {p.receipt.number}
                  </span>
                  {!p.receipt.voidedAt && (
                    <ReceiptPdfButton receiptId={p.receipt.id} label="PDF" variant="ghost" />
                  )}
                </div>
              ) : (
                '—'
              ),
          },
          {
            header: '狀態',
            cell: (p) =>
              p.reversalOfId ? (
                <Badge variant="outline">沖正單</Badge>
              ) : p.reversedById ? (
                <Badge variant="outline" className="text-muted-foreground">
                  已沖正
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-800"
                >
                  有效
                </Badge>
              ),
          },
          {
            header: <span className="sr-only">操作</span>,
            align: 'right',
            cell: (p) =>
              !p.reversalOfId && !p.reversedById ? (
                <Button variant="ghost" size="sm" onClick={() => setReversing(p)}>
                  沖正
                </Button>
              ) : null,
          },
        ]}
      />
      {query.data && query.data.total > PAGE_SIZE && (
        <PaginationBar
          page={query.data.page}
          pageSize={query.data.pageSize}
          total={query.data.total}
          onPageChange={setPage}
        />
      )}
      {reversing && <ReversePaymentDialog payment={reversing} onClose={() => setReversing(null)} />}
    </>
  );
}
