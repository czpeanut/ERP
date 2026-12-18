'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { TermSelect } from '@/components/books/term-select';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { DownloadButton } from '@/components/common/download-button';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { bookKeys, MOVEMENT_KIND_LABELS, type BookStock } from '@/lib/books';
import { todayTaipei } from '@/lib/dates';
import { formatDate, formatDateTime } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 分校書庫：進書、補書由廠商送達自動記錄；分校輸入發書；學期結束「入庫並記錄」。 */
export default function BookInventoryPage() {
  const [term, setTerm] = useState('');
  const [issuing, setIssuing] = useState<BookStock | null>(null);
  const [settling, setSettling] = useState<BookStock | null>(null);
  const [history, setHistory] = useState<BookStock | null>(null);
  const query = term ? { term } : {};
  const stock = useQuery({
    queryKey: [...bookKeys.inventory, 'stock', term],
    queryFn: async () => unwrap(await api.GET('/book-inventory', { params: { query } })),
  });
  const settlements = useQuery({
    queryKey: [...bookKeys.inventory, 'settlements', term],
    queryFn: async () =>
      unwrap(await api.GET('/book-inventory/settlements', { params: { query } })),
  });
  const settle = useApiMutation({
    mutationFn: async (bookId: string) =>
      unwrap(await api.POST('/book-inventory/{bookId}/settle', { params: { path: { bookId } } })),
    invalidate: [bookKeys.inventory],
    successMessage: (s) => `已入庫並記錄，剩餘 ${s.remaining} 本結轉為下一期期初`,
  });

  return (
    <>
      <PageHeader
        title="書庫"
        description="進書、補書在廠商送達時自動記錄；發書與學生退回由分校輸入。"
        actions={
          <>
            <DownloadButton
              label="匯出書庫"
              filename={`書庫${term ? `-${term}` : ''}.xlsx`}
              fetchFile={() =>
                api.GET('/book-inventory/export.xlsx', { params: { query }, parseAs: 'blob' })
              }
            />
            <DownloadButton
              label="匯出入庫紀錄"
              filename={`入庫紀錄${term ? `-${term}` : ''}.xlsx`}
              fetchFile={() =>
                api.GET('/book-inventory/settlements/export.xlsx', {
                  params: { query },
                  parseAs: 'blob',
                })
              }
            />
          </>
        }
      />
      <div className="mb-4">
        <TermSelect value={term} onChange={setTerm} allowAll />
      </div>
      <DataTable
        aria-label="書庫"
        rows={stock.data}
        rowKey={(s) => s.bookId}
        loading={stock.isPending}
        error={stock.error}
        empty="書庫還沒有紀錄；叫書送達後會出現在這裡"
        columns={[
          { header: '學期', cell: (s) => <span className="font-mono">{s.term}</span> },
          {
            header: '書名',
            cell: (s) => (
              <button
                type="button"
                className="text-left hover:underline"
                onClick={() => setHistory(s)}
              >
                {s.title}
                <span className="block text-xs text-muted-foreground">
                  {s.grade} 年級・{s.vendorName}
                </span>
              </button>
            ),
          },
          { header: '期初', align: 'right', cell: (s) => s.carried },
          { header: '進書', align: 'right', cell: (s) => s.received },
          { header: '補書', align: 'right', cell: (s) => s.restocked },
          { header: '發書', align: 'right', cell: (s) => s.issued },
          {
            header: '剩餘',
            align: 'right',
            cell: (s) => <span className="font-semibold">{s.remaining}</span>,
          },
          {
            header: '在途',
            align: 'right',
            cell: (s) => (s.onOrder ? <span className="text-sky-700">{s.onOrder}</span> : 0),
          },
          {
            header: '',
            align: 'right',
            cell: (s) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="outline" onClick={() => setIssuing(s)}>
                  發書
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSettling(s)}>
                  入庫並記錄
                </Button>
              </div>
            ),
          },
        ]}
      />

      <h2 className="mt-8 mb-3 text-lg font-semibold">入庫紀錄</h2>
      <DataTable
        aria-label="入庫紀錄"
        rows={settlements.data}
        rowKey={(s) => s.id}
        loading={settlements.isPending}
        error={settlements.error}
        empty="還沒有入庫紀錄"
        columns={[
          { header: '結清時間', cell: (s) => formatDateTime(s.settledAt) },
          { header: '書名', cell: (s) => s.title },
          { header: '期初', align: 'right', cell: (s) => s.carried },
          { header: '進書', align: 'right', cell: (s) => s.received },
          { header: '補書', align: 'right', cell: (s) => s.restocked },
          { header: '發書', align: 'right', cell: (s) => s.issued },
          { header: '結轉', align: 'right', cell: (s) => s.remaining },
          { header: '結清人', cell: (s) => s.settledByName },
        ]}
      />

      {issuing && <IssueDialog stock={issuing} onClose={() => setIssuing(null)} />}
      {history && <MovementsDialog stock={history} onClose={() => setHistory(null)} />}
      <ConfirmDialog
        open={settling !== null}
        onOpenChange={(open) => !open && setSettling(null)}
        title={`「${settling?.title ?? ''}」入庫並記錄？`}
        description={
          settling &&
          `目前這一期的紀錄會結清保存（可匯出 Excel），剩餘 ${settling.remaining} 本結轉為下一期的期初。`
        }
        confirmLabel="入庫並記錄"
        onConfirm={() => settling && settle.mutate(settling.bookId)}
      />
    </>
  );
}

function IssueDialog({ stock, onClose }: { stock: BookStock; onClose: () => void }) {
  const [mode, setMode] = useState<'issue' | 'return'>('issue');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(todayTaipei());
  const [note, setNote] = useState('');
  const issue = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/book-inventory/{bookId}/issue', {
          params: { path: { bookId: stock.bookId } },
          body: {
            quantity: (mode === 'issue' ? 1 : -1) * Number(quantity),
            occurredOn: date,
            note: note || null,
          },
        }),
      ),
    invalidate: [bookKeys.inventory],
    successMessage: (s) => `已記錄，剩餘 ${s.remaining} 本`,
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${stock.title}：發書`}
      description={`目前剩餘 ${stock.remaining} 本、已發出 ${stock.issued} 本。`}
      submitLabel="記錄"
      submitting={issue.isPending}
      error={issue.error}
      onSubmit={() => issue.mutate()}
    >
      <div className="flex gap-2" role="radiogroup" aria-label="類型">
        {(['issue', 'return'] as const).map((m) => (
          <Button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            variant={mode === m ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode(m)}
          >
            {m === 'issue' ? '發給學生' : '學生退回'}
          </Button>
        ))}
      </div>
      <Field label="本數" htmlFor="issue-qty" required>
        <Input
          id="issue-qty"
          type="number"
          min={1}
          required
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </Field>
      <Field label="日期" htmlFor="issue-date" required>
        <Input
          id="issue-date"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>
      <Field label="備註" htmlFor="issue-note">
        <Input
          id="issue-note"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function MovementsDialog({ stock, onClose }: { stock: BookStock; onClose: () => void }) {
  const moves = useQuery({
    queryKey: [...bookKeys.inventory, 'movements', stock.bookId],
    queryFn: async () =>
      unwrap(
        await api.GET('/book-inventory/{bookId}/movements', {
          params: { path: { bookId: stock.bookId } },
        }),
      ),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{stock.title}：進出紀錄</DialogTitle>
        </DialogHeader>
        <DataTable
          aria-label="進出紀錄"
          rows={moves.data}
          rowKey={(m) => m.id}
          loading={moves.isPending}
          error={moves.error}
          empty="沒有紀錄"
          columns={[
            { header: '日期', cell: (m) => formatDate(m.occurredOn) },
            {
              header: '類型',
              cell: (m) =>
                m.kind === 'ISSUED' && m.quantity < 0 ? '學生退回' : MOVEMENT_KIND_LABELS[m.kind],
            },
            { header: '本數', align: 'right', cell: (m) => Math.abs(m.quantity) },
            { header: '備註', cell: (m) => m.note ?? '—' },
            { header: '記錄人', cell: (m) => m.createdByName ?? '廠商送達' },
            {
              header: '',
              cell: (m) =>
                m.settlementId ? (
                  <span className="text-xs text-muted-foreground">已結清</span>
                ) : null,
            },
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}
