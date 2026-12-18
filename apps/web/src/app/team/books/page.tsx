'use client';

import { useQuery } from '@tanstack/react-query';
import { Copy, ExternalLink, Plus } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { TermSelect } from '@/components/books/term-select';
import { DataTable } from '@/components/common/data-table';
import { OptionSelect } from '@/components/common/entity-selects';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { PageHeader } from '@/components/common/page-header';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { bookKeys, currentTerm, nextTerm, previousTerm, type Book } from '@/lib/books';
import { formatMoney } from '@/lib/format';
import { useTeam } from '@/lib/team/team-provider';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 書單：團隊負責人每學期設定各年級的書（4 月、12 月會收到提醒）。 */
export default function TeamBooksPage() {
  const { current, teamHeader } = useTeam();
  const params = useSearchParams();
  const [term, setTerm] = useState(params.get('term') ?? nextTerm(currentTerm()));
  const [editing, setEditing] = useState<Book | 'new' | null>(null);
  const key = ['team', current.id, 'books', term];
  const books = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(await api.GET('/team/books', { params: { header: teamHeader, query: { term } } })),
  });
  const stats = useQuery({
    queryKey: ['team', current.id, 'book-stats', term],
    queryFn: async () =>
      unwrap(
        await api.GET('/team/books/stats', { params: { header: teamHeader, query: { term } } }),
      ),
  });
  const from = previousTerm(term);
  const copy = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/team/books/copy', {
          params: { header: teamHeader, query: { from, to: term } },
        }),
      ),
    invalidate: [key],
    successMessage: (rows) => `已複製，${term} 共 ${rows.length} 本書`,
  });

  return (
    <>
      <PageHeader
        title="書單"
        description="分校依書單叫書；不同廠商的書會自動拆單寄給各廠商。"
        actions={
          <>
            <Button variant="outline" onClick={() => copy.mutate()} disabled={copy.isPending}>
              <Copy className="size-4" />從 {from} 複製
            </Button>
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" />
              新增書
            </Button>
          </>
        }
      />
      <div className="mb-4">
        <TermSelect value={term} onChange={setTerm} />
      </div>
      <DataTable
        aria-label="書單"
        rows={books.data}
        rowKey={(b) => b.id}
        loading={books.isPending}
        error={books.error}
        empty={`${term} 還沒有書單，按「新增書」或從上一學期複製`}
        columns={[
          { header: '年級', cell: (b) => `${b.grade} 年級` },
          {
            header: '書名',
            cell: (b) => (
              <div className="flex items-center gap-2">
                {b.coverUrl && (
                  <img src={b.coverUrl} alt="" className="size-8 rounded object-cover" />
                )}
                <span className="font-medium">{b.title}</span>
              </div>
            ),
          },
          { header: '廠商', cell: (b) => b.vendorName },
          {
            header: '單價',
            align: 'right',
            cell: (b) => (b.unitPrice === null ? '—' : formatMoney(b.unitPrice)),
          },
          {
            header: '講義',
            cell: (b) =>
              b.handoutUrl ? (
                <a
                  href={b.handoutUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sm hover:underline"
                >
                  開啟 <ExternalLink className="size-3" />
                </a>
              ) : (
                '—'
              ),
          },
          { header: '狀態', cell: (b) => <ActiveBadge active={b.active} /> },
          {
            header: '',
            align: 'right',
            cell: (b) => (
              <Button size="sm" variant="outline" onClick={() => setEditing(b)}>
                編輯
              </Button>
            ),
          },
        ]}
      />

      <h2 className="mt-8 mb-3 text-lg font-semibold">各講師叫書量</h2>
      <DataTable
        aria-label="各講師叫書量"
        rows={stats.data}
        rowKey={(r) => `${r.teacherId ?? '-'}:${r.bookId}`}
        loading={stats.isPending}
        error={stats.error}
        empty="這個學期還沒有叫書"
        columns={[
          { header: '講師', cell: (r) => r.teacherName },
          { header: '年級', cell: (r) => `${r.grade} 年級` },
          { header: '書名', cell: (r) => r.title },
          { header: '叫書', align: 'right', cell: (r) => r.initial },
          { header: '補書', align: 'right', cell: (r) => r.restock },
        ]}
      />
      {editing && (
        <BookDialog
          term={term}
          book={editing === 'new' ? null : editing}
          invalidateKey={key}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function BookDialog({
  term,
  book,
  invalidateKey,
  onClose,
}: {
  term: string;
  book: Book | null;
  invalidateKey: unknown[];
  onClose: () => void;
}) {
  const { teamHeader } = useTeam();
  const [grade, setGrade] = useState(String(book?.grade ?? 1));
  const [title, setTitle] = useState(book?.title ?? '');
  const [vendorId, setVendorId] = useState(book?.vendorId ?? '');
  const [unitPrice, setUnitPrice] = useState(book?.unitPrice?.toString() ?? '');
  const [coverUrl, setCoverUrl] = useState(book?.coverUrl ?? '');
  const [handoutUrl, setHandoutUrl] = useState(book?.handoutUrl ?? '');
  const [note, setNote] = useState(book?.note ?? '');
  const [active, setActive] = useState(book?.active ?? true);
  const vendors = useQuery({
    queryKey: bookKeys.vendors,
    queryFn: async () => unwrap(await api.GET('/vendors')),
  });
  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        grade: Number(grade),
        title: title.trim(),
        vendorId,
        unitPrice: unitPrice === '' ? null : Number(unitPrice),
        coverUrl: coverUrl.trim() || null,
        handoutUrl: handoutUrl.trim() || null,
        note: note.trim() || null,
      };
      return book
        ? unwrap(
            await api.PATCH('/team/books/{id}', {
              params: { header: teamHeader, path: { id: book.id } },
              body: { ...body, active },
            }),
          )
        : unwrap(
            await api.POST('/team/books', {
              params: { header: teamHeader },
              body: { ...body, term },
            }),
          );
    },
    invalidate: [invalidateKey],
    successMessage: '已儲存',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={book ? '編輯書' : `新增 ${term} 的書`}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => save.mutate()}
    >
      <Field label="年級" htmlFor="b-grade" required>
        <OptionSelect
          id="b-grade"
          value={grade}
          onChange={setGrade}
          options={[1, 2, 3].map((g) => ({ id: String(g), label: `${g} 年級` }))}
        />
      </Field>
      <Field label="書名" htmlFor="b-title" required>
        <Input id="b-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="廠商" htmlFor="b-vendor" required>
        <OptionSelect
          id="b-vendor"
          value={vendorId}
          onChange={setVendorId}
          loading={vendors.isPending}
          options={(vendors.data ?? []).map((v) => ({ id: v.id, label: v.name }))}
        />
      </Field>
      <Field label="單價（元）" htmlFor="b-price">
        <Input
          id="b-price"
          type="number"
          min={0}
          value={unitPrice}
          onChange={(e) => setUnitPrice(e.target.value)}
        />
      </Field>
      <Field label="封面圖片網址" htmlFor="b-cover">
        <Input
          id="b-cover"
          type="url"
          value={coverUrl}
          onChange={(e) => setCoverUrl(e.target.value)}
        />
      </Field>
      <Field label="講義檔案網址" htmlFor="b-handout" hint="例如 Google 雲端硬碟的分享連結">
        <Input
          id="b-handout"
          type="url"
          value={handoutUrl}
          onChange={(e) => setHandoutUrl(e.target.value)}
        />
      </Field>
      <Field label="備註" htmlFor="b-note">
        <Textarea id="b-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {book && (
        <div className="flex items-center gap-2">
          <Checkbox id="b-active" checked={active} onCheckedChange={(c) => setActive(c === true)} />
          <Label htmlFor="b-active">啟用（停用後分校不能再叫這本書）</Label>
        </div>
      )}
    </FormDialog>
  );
}
