'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Pencil, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { ActiveBadge, EnrollmentStatusBadge } from '@/components/common/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useBranch } from '@/lib/branch/branch-provider';
import { formatDate, formatDateTime } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { StudentFormDialog } from '../student-form-dialog';
import { LinkGuardianDialog } from './link-guardian-dialog';

type StudentGuardian = components['schemas']['StudentGuardianDto'];

export default function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { current } = useBranch();
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [unlinking, setUnlinking] = useState<StudentGuardian | null>(null);

  const query = useQuery({
    queryKey: ['students', id],
    queryFn: async () => unwrap(await api.GET('/students/{id}', { params: { path: { id } } })),
  });

  const toggleActive = useApiMutation({
    mutationFn: async (active: boolean) =>
      unwrap(await api.PATCH('/students/{id}', { params: { path: { id } }, body: { active } })),
    invalidate: [['students']],
    successMessage: (s) => (s.active ? '已重新啟用' : '已停用'),
  });

  const setPrimary = useApiMutation({
    mutationFn: async (g: StudentGuardian) =>
      unwrap(
        await api.PUT('/students/{id}/guardians/{guardianId}', {
          params: { path: { id, guardianId: g.guardianId } },
          body: { relation: g.relation, isPrimary: true },
        }),
      ),
    invalidate: [['students', id]],
    successMessage: '已更新主要聯絡人',
  });

  const unlink = useApiMutation({
    mutationFn: async (g: StudentGuardian) =>
      unwrap(
        await api.DELETE('/students/{id}/guardians/{guardianId}', {
          params: { path: { id, guardianId: g.guardianId } },
        }),
      ),
    invalidate: [['students', id], ['guardians']],
    successMessage: '已解除家長連結',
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
  const s = query.data;

  return (
    <>
      <BackLink />
      <PageHeader
        title={s.name}
        description={
          <span className="flex items-center gap-2">
            <span className="font-mono">{s.code}</span>
            <ActiveBadge active={s.active} />
          </span>
        }
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => toggleActive.mutate(!s.active)}
              disabled={toggleActive.isPending}
            >
              {s.active ? '停用' : '重新啟用'}
            </Button>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" />
              編輯
            </Button>
          </>
        }
      />
      <Card className="mb-6">
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
            <Info label="學校" value={s.school ?? '—'} />
            <Info label="年級" value={s.grade ?? '—'} />
            <Info label="生日" value={formatDate(s.birthDate)} />
            <Info label="電話" value={s.phone ?? '—'} />
            <Info label="備註" value={s.note ?? '—'} />
          </dl>
        </CardContent>
      </Card>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">家長／緊急聯絡人</h2>
        <Button variant="outline" onClick={() => setLinking(true)}>
          <UserPlus className="size-4" />
          連結家長
        </Button>
      </div>
      <DataTable
        aria-label="家長"
        rows={s.guardians}
        rowKey={(g) => g.guardianId}
        empty="還沒有家長資料"
        columns={[
          {
            header: '姓名',
            cell: (g) => (
              <span className="flex items-center gap-2">
                <Link href={`/guardians/${g.guardianId}`} className="hover:underline">
                  {g.name}
                </Link>
                {g.isPrimary && <Badge>主要聯絡人</Badge>}
              </span>
            ),
          },
          { header: '關係', cell: (g) => g.relation },
          { header: '電話', cell: (g) => g.phone },
          { header: 'Email', cell: (g) => g.email ?? '—' },
          { header: 'LINE', cell: (g) => g.lineId ?? '—' },
          {
            header: <span className="sr-only">操作</span>,
            align: 'right',
            cell: (g) => (
              <div className="flex justify-end gap-1">
                {!g.isPrimary && (
                  <Button variant="ghost" size="sm" onClick={() => setPrimary.mutate(g)}>
                    設為主要
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setUnlinking(g)}>
                  解除連結
                </Button>
              </div>
            ),
          },
        ]}
      />

      <h2 className="mt-8 mb-3 text-lg font-semibold">{current.name}的報名紀錄</h2>
      <DataTable
        aria-label="報名紀錄"
        rows={s.enrollments}
        rowKey={(e) => e.id}
        empty="在這個分校沒有報名紀錄"
        columns={[
          {
            header: '班級',
            cell: (e) => (
              <Link href={`/classes/${e.classId}`} className="hover:underline">
                {e.className}
                <span className="ml-2 font-mono text-xs text-muted-foreground">{e.classCode}</span>
              </Link>
            ),
          },
          { header: '報名時間', cell: (e) => formatDateTime(e.enrolledAt) },
          { header: '狀態', cell: (e) => <EnrollmentStatusBadge status={e.status} /> },
        ]}
      />

      {editing && <StudentFormDialog student={s} onClose={() => setEditing(false)} />}
      {linking && <LinkGuardianDialog studentId={id} onClose={() => setLinking(false)} />}
      <ConfirmDialog
        open={unlinking !== null}
        onOpenChange={() => setUnlinking(null)}
        title="解除家長連結"
        description={
          unlinking
            ? `解除 ${unlinking.name}（${unlinking.relation}）與 ${s.name} 的連結？家長資料不會刪除。`
            : undefined
        }
        confirmLabel="解除連結"
        destructive
        onConfirm={() => unlinking && unlink.mutate(unlinking)}
      />
    </>
  );
}

function BackLink() {
  return (
    <Link
      href="/students"
      className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      學生列表
    </Link>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
