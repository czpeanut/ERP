'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { TermSelect } from '@/components/books/term-select';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { bookKeys, currentTerm, ORDER_KIND_LABELS, type BookOrderKind } from '@/lib/books';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 叫書／補書：選學期，填各書的數量。不同廠商的書會自動拆成多張單。 */
export function OrderCreateDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [term, setTerm] = useState(currentTerm());
  const [kind, setKind] = useState<BookOrderKind>('INITIAL');
  const [qty, setQty] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const catalog = useQuery({
    queryKey: bookKeys.catalog(term),
    queryFn: async () => unwrap(await api.GET('/books', { params: { query: { term } } })),
  });
  const lines = Object.entries(qty)
    .map(([bookId, q]) => ({ bookId, quantity: Number(q) }))
    .filter((l) => Number.isInteger(l.quantity) && l.quantity > 0);

  const create = useApiMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/book-orders', { body: { kind, lines, note: note || null } })),
    invalidate: [bookKeys.orders, bookKeys.inventory],
    successMessage: (orders) =>
      orders.length > 1 ? `已送出 ${orders.length} 張叫書單（依廠商拆單）` : '已送出叫書單',
    toastOnError: false,
    onSuccess: (orders) => {
      onClose();
      if (orders.length === 1) router.push(`/book-orders/${orders[0]!.id}`);
    },
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="叫書"
      description="填寫要叫的數量，送出後會通知廠商（站內通知與 Email）。"
      submitLabel={`送出（${lines.reduce((s, l) => s + l.quantity, 0)} 本）`}
      submitting={create.isPending}
      error={create.error}
      onSubmit={() => lines.length > 0 && create.mutate()}
    >
      <div className="flex flex-wrap gap-4">
        <Field label="學期" htmlFor="order-term">
          <TermSelect
            id="order-term"
            value={term}
            onChange={(t) => {
              setTerm(t);
              setQty({});
            }}
          />
        </Field>
        <Field label="類型" htmlFor="order-kind">
          <Select value={kind} onValueChange={(v) => setKind(v as BookOrderKind)}>
            <SelectTrigger id="order-kind" className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(ORDER_KIND_LABELS) as BookOrderKind[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {ORDER_KIND_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="space-y-2">
        {catalog.isPending ? (
          <p className="text-sm text-muted-foreground">載入書單中…</p>
        ) : catalog.data?.length ? (
          catalog.data.map((b) => (
            <div key={b.id} className="flex items-center gap-3 rounded-md border p-2">
              {b.coverUrl ? (
                <img src={b.coverUrl} alt="" className="size-10 rounded object-cover" />
              ) : null}
              <label htmlFor={`qty-${b.id}`} className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{b.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {b.grade} 年級・{b.teamName}・{b.vendorName}
                </span>
              </label>
              <Input
                id={`qty-${b.id}`}
                type="number"
                min={0}
                inputMode="numeric"
                className="w-24"
                value={qty[b.id] ?? ''}
                placeholder="0"
                onChange={(e) => setQty({ ...qty, [b.id]: e.target.value })}
              />
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            這個學期還沒有書單，請團隊負責人先設定書單。
          </p>
        )}
      </div>
      <Field label="備註" htmlFor="order-note">
        <Textarea
          id="order-note"
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}
