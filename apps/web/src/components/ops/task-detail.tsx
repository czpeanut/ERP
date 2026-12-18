'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/format';
import { opsKeys } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';
import { DueBadge } from './due-badge';

const KIND = { BRANCH: '分校', TEAM: '團隊', USER: '講師' } as const;

/** 我指派的任務：各負責對象的繳交狀況。 */
export function TaskDetail({ id, backHref }: { id: string; backHref: string }) {
  const [cancelling, setCancelling] = useState(false);
  const task = useQuery({
    queryKey: opsKeys.task(id),
    queryFn: async () => unwrap(await api.GET('/tasks/{id}', { params: { path: { id } } })),
  });
  const cancel = useApiMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/tasks/{id}/cancel', { params: { path: { id } } })),
    invalidate: [opsKeys.assigned],
    successMessage: '已取消任務',
  });
  if (task.isPending) return <PageLoading />;
  if (task.error) return <ErrorAlert error={task.error} />;
  const t = task.data;
  return (
    <>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link href={backHref}>
          <ArrowLeft className="size-4" />
          任務
        </Link>
      </Button>
      <PageHeader
        title={t.title}
        description={`截止 ${formatDateTime(t.dueAt)}・${t.submitted} / ${t.total} 已繳交${t.cancelledAt ? '・已取消' : ''}`}
        actions={
          !t.cancelledAt && (
            <Button variant="outline" onClick={() => setCancelling(true)}>
              取消任務
            </Button>
          )
        }
      />
      {(t.description || t.link) && (
        <div className="mb-4 space-y-1 rounded-md border bg-background p-4 text-sm">
          {t.description && <p className="whitespace-pre-line">{t.description}</p>}
          {t.link && (
            <a
              href={t.link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
            >
              上傳連結 <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      )}
      <DataTable
        aria-label="繳交狀況"
        rows={t.assignments}
        rowKey={(a) => a.id}
        columns={[
          { header: '類型', cell: (a) => KIND[a.targetKind] },
          { header: '負責', cell: (a) => a.targetName },
          { header: '狀態', cell: (a) => <DueBadge dueAt={t.dueAt} submittedAt={a.submittedAt} /> },
          {
            header: '繳交',
            cell: (a) =>
              a.submittedAt ? `${a.submittedByName ?? ''}・${formatDateTime(a.submittedAt)}` : '—',
          },
          {
            header: '備註／檔案',
            cell: (a) => (
              <div className="text-sm">
                {a.submissionNote && <p>{a.submissionNote}</p>}
                {a.submissionLink && (
                  <a
                    href={a.submissionLink}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline"
                  >
                    檔案連結
                  </a>
                )}
                {!a.submissionNote && !a.submissionLink && '—'}
              </div>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="取消這個任務？"
        description="取消後負責人不會再看到這個任務，也不會再收到提醒。"
        confirmLabel="取消任務"
        destructive
        onConfirm={() => cancel.mutate()}
      />
    </>
  );
}
