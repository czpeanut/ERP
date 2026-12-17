'use client';

import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ReceiptPdfButton } from '@/components/billing/receipt-pdf-button';
import { OptionSelect } from '@/components/common/entity-selects';
import { ErrorAlert } from '@/components/common/error-alert';
import { Field } from '@/components/common/field';
import { PageHeader } from '@/components/common/page-header';
import { SearchInput } from '@/components/common/search-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { todayTaipei } from '@/lib/dates';
import { formatDate, formatMoney } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/lib/labels';
import { parseIntegerInput } from '@/lib/parse';
import { checkAllocations } from '@/lib/payment-allocation';
import { useApiMutation } from '@/lib/use-api-mutation';

type Student = components['schemas']['StudentDto'];
type Invoice = components['schemas']['InvoiceDto'];
type Payment = components['schemas']['PaymentDto'];
type PaymentMethod = components['schemas']['PaymentMethod'];

/**
 * 收款：選學生 → 勾選帳單（可多張）並輸入各張沖帳金額 → 收款金額、方式、營業日 → 送出後顯示收據，可列印 PDF。
 * 收款金額大於沖帳合計時，差額為預收款。
 */
export default function NewPaymentPage() {
  const params = useSearchParams();
  const [studentId, setStudentId] = useState(params.get('student') ?? '');
  const [done, setDone] = useState<Payment | null>(null);

  return (
    <>
      <PageHeader title="收款" description="一筆收款可沖多張帳單；多收的金額記為預收款。" />
      {done ? (
        <PaymentDone payment={done} onAnother={() => (setDone(null), setStudentId(''))} />
      ) : !studentId ? (
        <StudentPicker onPick={(s) => setStudentId(s.id)} />
      ) : (
        <PaymentForm
          key={studentId}
          studentId={studentId}
          preselectInvoiceId={params.get('invoice')}
          onChangeStudent={() => setStudentId('')}
          onDone={setDone}
        />
      )}
    </>
  );
}

function StudentPicker({ onPick }: { onPick: (s: Student) => void }) {
  const [q, setQ] = useState('');
  const students = useQuery({
    queryKey: ['students', 'search', q],
    queryFn: async () =>
      unwrap(await api.GET('/students', { params: { query: { q, pageSize: 10 } } })).items,
    enabled: q.length > 0,
  });
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle className="text-base">選擇學生</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <SearchInput
          value={q}
          onChange={setQ}
          placeholder="輸入姓名或學號搜尋"
          className="w-full"
        />
        {q && (
          <ul className="rounded-md border text-sm" aria-label="搜尋結果">
            {students.isPending ? (
              <li className="px-3 py-2 text-muted-foreground">搜尋中…</li>
            ) : students.data?.length ? (
              students.data.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-muted"
                    onClick={() => onPick(s)}
                  >
                    <span className="font-mono text-muted-foreground">{s.code}</span> {s.name}
                  </button>
                </li>
              ))
            ) : (
              <li className="px-3 py-2 text-muted-foreground">找不到符合的學生</li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function PaymentForm({
  studentId,
  preselectInvoiceId,
  onChangeStudent,
  onDone,
}: {
  studentId: string;
  preselectInvoiceId: string | null;
  onChangeStudent: () => void;
  onDone: (p: Payment) => void;
}) {
  const today = todayTaipei();
  const student = useQuery({
    queryKey: ['students', studentId],
    queryFn: async () =>
      unwrap(await api.GET('/students/{id}', { params: { path: { id: studentId } } })),
  });
  const invoices = useQuery({
    queryKey: ['invoices', { studentId, open: true }],
    queryFn: async () =>
      unwrap(await api.GET('/invoices', { params: { query: { studentId, pageSize: 100 } } }))
        .items.filter((i) => i.status !== 'VOID' && i.balanceAmount > 0)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
  });

  // 帳單 ID → 沖帳金額輸入
  const [selected, setSelected] = useState<Map<string, string>>(new Map());
  const [amountText, setAmountText] = useState('');
  const [amountTouched, setAmountTouched] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [businessDate, setBusinessDate] = useState(today);
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  // 預設勾選：從帳單頁進來時勾選該張；否則勾選全部未付帳單
  useEffect(() => {
    if (!invoices.data || selected.size > 0) return;
    const initial = invoices.data.filter((i) => !preselectInvoiceId || i.id === preselectInvoiceId);
    setSelected(new Map(initial.map((i) => [i.id, String(i.balanceAmount)])));
    // 只在帳單載入後初始化一次（selected 不列為相依）
  }, [invoices.data]);

  const rows = useMemo(
    () =>
      (invoices.data ?? [])
        .filter((i) => selected.has(i.id))
        .map((i) => ({ invoice: i, amount: parseIntegerInput(selected.get(i.id) ?? '') })),
    [invoices.data, selected],
  );
  const allocatedSum = rows.reduce(
    (s, r) => s + (r.amount && !Number.isNaN(r.amount) ? r.amount : 0),
    0,
  );
  // 收款金額沒被手動修改時，等於沖帳合計
  const amount = amountTouched ? parseIntegerInput(amountText) : allocatedSum || null;
  const check = checkAllocations(amount, rows);
  const dateError = !businessDate
    ? '請選擇營業日'
    : businessDate > today
      ? '營業日不能晚於今天'
      : null;
  const hasErrors = !!check.error || check.rowErrors.size > 0 || !!dateError;

  const toggle = (inv: Invoice, on: boolean) =>
    setSelected((m) => {
      const next = new Map(m);
      if (on) next.set(inv.id, String(inv.balanceAmount));
      else next.delete(inv.id);
      return next;
    });

  const pay = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/payments', {
          body: {
            studentId,
            method,
            amount: amount as number,
            businessDate,
            note: note.trim() || undefined,
            allocations: rows.map((r) => ({ invoiceId: r.invoice.id, amount: r.amount as number })),
          },
        }),
      ),
    invalidate: [['invoices'], ['payments'], ['receipts']],
    successMessage: (p) => `已收款 ${formatMoney(p.amount)}`,
    toastOnError: false,
    onSuccess: onDone,
  });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setShowErrors(true);
        if (!hasErrors) pay.mutate();
      }}
    >
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm text-muted-foreground">學生</p>
            <p className="font-medium" data-testid="payment-student">
              {student.data ? (
                <>
                  {student.data.name}
                  <span className="ml-2 font-mono text-sm text-muted-foreground">
                    {student.data.code}
                  </span>
                </>
              ) : (
                '載入中…'
              )}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onChangeStudent}>
            換學生
          </Button>
        </CardContent>
      </Card>

      <section>
        <h2 className="mb-2 text-lg font-semibold">未付帳單</h2>
        {invoices.isError ? (
          <ErrorAlert error={invoices.error} />
        ) : invoices.data && invoices.data.length === 0 ? (
          <p className="rounded-md border bg-background p-4 text-sm text-muted-foreground">
            這位學生沒有未付帳單；收款會全部記為預收款。
          </p>
        ) : (
          <div className="rounded-md border bg-background">
            <Table aria-label="未付帳單">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>帳單號碼</TableHead>
                  <TableHead>繳費期限</TableHead>
                  <TableHead className="text-right">未付餘額</TableHead>
                  <TableHead className="w-40 text-right">本次沖帳</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(invoices.data ?? []).map((inv) => {
                  const checked = selected.has(inv.id);
                  const err = showErrors ? check.rowErrors.get(inv.id) : undefined;
                  return (
                    <TableRow key={inv.id}>
                      <TableCell>
                        <Checkbox
                          aria-label={`沖帳 ${inv.number}`}
                          checked={checked}
                          onCheckedChange={(v) => toggle(inv, v === true)}
                        />
                      </TableCell>
                      <TableCell className="font-mono">{inv.number}</TableCell>
                      <TableCell className={inv.dueDate < today ? 'text-destructive' : undefined}>
                        {formatDate(inv.dueDate)}
                        {inv.dueDate < today && '（逾期）'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(inv.balanceAmount)}
                      </TableCell>
                      <TableCell className="text-right">
                        {checked && (
                          <>
                            <Input
                              aria-label={`${inv.number} 沖帳金額`}
                              inputMode="numeric"
                              className="text-right tabular-nums"
                              value={selected.get(inv.id)}
                              onChange={(e) =>
                                setSelected((m) => new Map(m).set(inv.id, e.target.value))
                              }
                            />
                            {err && <p className="mt-1 text-xs text-destructive">{err}</p>}
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className="grid max-w-3xl gap-4 md:grid-cols-2">
        <Field
          label="收款金額（元）"
          htmlFor="amount"
          required
          error={showErrors ? check.error : null}
          hint={
            check.unallocated > 0
              ? `沖帳 ${formatMoney(check.total)}，預收 ${formatMoney(check.unallocated)}`
              : `沖帳合計 ${formatMoney(check.total)}`
          }
        >
          <Input
            id="amount"
            inputMode="numeric"
            className="text-right text-lg font-semibold tabular-nums"
            value={amountTouched ? amountText : allocatedSum ? String(allocatedSum) : ''}
            onChange={(e) => (setAmountTouched(true), setAmountText(e.target.value))}
          />
        </Field>
        <Field label="付款方式" htmlFor="method" required>
          <OptionSelect
            id="method"
            value={method}
            onChange={(v) => setMethod(v as PaymentMethod)}
            options={(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => ({
              id: m,
              label: PAYMENT_METHOD_LABELS[m],
            }))}
          />
        </Field>
        <Field
          label="營業日"
          htmlFor="businessDate"
          required
          error={showErrors ? dateError : null}
          hint="已日結的營業日不能收款"
        >
          <Input
            id="businessDate"
            type="date"
            max={today}
            value={businessDate}
            onChange={(e) => setBusinessDate(e.target.value)}
          />
        </Field>
        <Field label="備註" htmlFor="note">
          <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </section>

      {pay.error ? <ErrorAlert error={pay.error} className="max-w-3xl" /> : null}
      <Button type="submit" size="lg" disabled={pay.isPending}>
        {pay.isPending
          ? '處理中…'
          : `確認收款${amount && !Number.isNaN(amount) ? ` ${formatMoney(amount)}` : ''}`}
      </Button>
    </form>
  );
}

function PaymentDone({ payment, onAnother }: { payment: Payment; onAnother: () => void }) {
  return (
    <Card className="max-w-xl" data-testid="payment-done">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CircleCheck className="size-5 text-emerald-600" />
          收款完成 {formatMoney(payment.amount)}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="grid grid-cols-2 gap-y-2">
          <dt className="text-muted-foreground">收據號碼</dt>
          <dd className="font-mono" data-testid="receipt-number">
            {payment.receipt?.number ?? '—'}
          </dd>
          <dt className="text-muted-foreground">付款方式</dt>
          <dd>{PAYMENT_METHOD_LABELS[payment.method]}</dd>
          <dt className="text-muted-foreground">營業日</dt>
          <dd>{formatDate(payment.businessDate)}</dd>
          {payment.allocations.map((a) => (
            <div key={a.invoiceId} className="contents">
              <dt className="text-muted-foreground">
                沖帳{' '}
                <Link href={`/invoices/${a.invoiceId}`} className="font-mono hover:underline">
                  {a.invoiceNumber}
                </Link>
              </dt>
              <dd className="tabular-nums">{formatMoney(a.amount)}</dd>
            </div>
          ))}
          {payment.unallocatedAmount > 0 && (
            <>
              <dt className="text-muted-foreground">預收款</dt>
              <dd className="tabular-nums">{formatMoney(payment.unallocatedAmount)}</dd>
            </>
          )}
        </dl>
        <div className="flex flex-wrap gap-2">
          {payment.receipt && (
            <ReceiptPdfButton
              receiptId={payment.receipt.id}
              label="列印收據 PDF"
              variant="default"
              size="default"
            />
          )}
          <Button variant="outline" asChild>
            <Link href={`/students/${payment.studentId}/account`}>學生帳務</Link>
          </Button>
          <Button variant="outline" onClick={onAnother}>
            繼續收款
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
