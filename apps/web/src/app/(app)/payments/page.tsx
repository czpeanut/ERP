'use client';

import { HandCoins } from 'lucide-react';
import Link from 'next/link';
import type { components } from '@/api/schema';
import { PaymentsTable } from '@/components/billing/payments-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { addDays, todayTaipei } from '@/lib/dates';
import { PAYMENT_METHOD_LABELS } from '@/lib/labels';
import { useListParams } from '@/lib/use-list-params';

type PaymentMethod = components['schemas']['PaymentMethod'];

/** 收款紀錄：依營業日與付款方式查詢；可列印收據、沖正。 */
export default function PaymentsPage() {
  const today = todayTaipei();
  const { values, update } = useListParams(['from', 'to', 'method'] as const);
  const from = values.from || addDays(today, -30);
  const to = values.to || today;
  const method = (values.method || undefined) as PaymentMethod | undefined;

  return (
    <>
      <PageHeader
        title="收款紀錄"
        description="收款與沖正都不會修改原紀錄；沖正是新增一筆負數收款。"
        actions={
          <Button asChild>
            <Link href="/payments/new">
              <HandCoins className="size-4" />
              收款
            </Link>
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="from">營業日起</Label>
          <Input
            id="from"
            type="date"
            value={from}
            max={to}
            onChange={(e) => update({ from: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="to">營業日迄</Label>
          <Input
            id="to"
            type="date"
            value={to}
            min={from}
            max={today}
            onChange={(e) => update({ to: e.target.value })}
          />
        </div>
        <OptionSelect
          aria-label="付款方式"
          className="w-32"
          value={values.method}
          onChange={(v) => update({ method: v })}
          allowNone
          noneLabel="全部方式"
          options={(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => ({
            id: m,
            label: PAYMENT_METHOD_LABELS[m],
          }))}
        />
      </div>
      <PaymentsTable
        key={`${from}-${to}-${method}`}
        filter={{ businessDateFrom: from, businessDateTo: to, method }}
        showStudent
      />
    </>
  );
}
