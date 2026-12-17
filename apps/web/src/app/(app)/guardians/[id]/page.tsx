'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { GuardianFormDialog } from '../guardian-form-dialog';

export default function GuardianDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: ['guardians', id],
    queryFn: async () => unwrap(await api.GET('/guardians/{id}', { params: { path: { id } } })),
  });

  const back = (
    <Link
      href="/guardians"
      className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      家長列表
    </Link>
  );
  if (query.isPending) return <PageLoading />;
  if (query.isError)
    return (
      <>
        {back}
        <ErrorAlert error={query.error} />
      </>
    );
  const g = query.data;

  return (
    <>
      {back}
      <PageHeader
        title={g.name}
        description={[g.phone, g.email, g.lineId && `LINE ${g.lineId}`].filter(Boolean).join('・')}
        actions={
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
            編輯
          </Button>
        }
      />
      <h2 className="mb-3 text-lg font-semibold">學生</h2>
      <DataTable
        aria-label="學生"
        rows={g.students}
        rowKey={(s) => s.studentId}
        empty="沒有連結的學生；請到學生頁「連結家長」"
        columns={[
          {
            header: '學生',
            cell: (s) => (
              <Link href={`/students/${s.studentId}`} className="hover:underline">
                <span className="font-mono text-muted-foreground">{s.code}</span> {s.name}
              </Link>
            ),
          },
          { header: '關係', cell: (s) => s.relation },
          { header: '', cell: (s) => (s.isPrimary ? <Badge>主要聯絡人</Badge> : null) },
        ]}
      />
      {editing && <GuardianFormDialog guardian={g} onClose={() => setEditing(false)} />}
    </>
  );
}
