'use client';

import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/format';
import { opsKeys, type MyTask } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';
import { DueBadge } from './due-badge';

/** 我要負責的任務，依截止時間排序；用上傳連結交檔案後按「繳交」。 */
export function MyTasks({ empty = '目前沒有任務' }: { empty?: string }) {
  const [submitting, setSubmitting] = useState<MyTask | null>(null);
  const tasks = useQuery({
    queryKey: opsKeys.myTasks,
    queryFn: async () => unwrap(await api.GET('/me/tasks')),
  });
  const unsubmit = useApiMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.POST('/me/tasks/{assignmentId}/unsubmit', {
          params: { path: { assignmentId: id } },
        }),
      ),
    invalidate: [opsKeys.myTasks],
    successMessage: '已取消繳交',
  });

  return (
    <>
      <DataTable
        aria-label="我的任務"
        rows={tasks.data}
        rowKey={(t) => t.assignmentId}
        loading={tasks.isPending}
        error={tasks.error}
        empty={empty}
        columns={[
          { header: '截止時間', cell: (t) => formatDateTime(t.dueAt) },
          {
            header: '任務',
            cell: (t) => (
              <div className="max-w-md">
                <p className="font-medium">{t.title}</p>
                {t.description && (
                  <p className="text-xs whitespace-pre-line text-muted-foreground">
                    {t.description}
                  </p>
                )}
              </div>
            ),
          },
          { header: '負責', cell: (t) => t.targetName },
          { header: '指派者', cell: (t) => t.assignedByName },
          {
            header: '上傳連結',
            cell: (t) =>
              t.link ? (
                <a
                  href={t.link}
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
          {
            header: '狀態',
            cell: (t) => (
              <div className="space-y-0.5">
                <DueBadge dueAt={t.dueAt} submittedAt={t.submittedAt} />
                {t.submittedAt && (
                  <p className="text-xs text-muted-foreground">
                    {t.submittedByName}・{formatDateTime(t.submittedAt)}
                  </p>
                )}
              </div>
            ),
          },
          {
            header: '',
            align: 'right',
            cell: (t) =>
              t.submittedAt ? (
                <Button size="sm" variant="ghost" onClick={() => unsubmit.mutate(t.assignmentId)}>
                  取消繳交
                </Button>
              ) : (
                <Button size="sm" onClick={() => setSubmitting(t)}>
                  繳交
                </Button>
              ),
          },
        ]}
      />
      {submitting && <SubmitDialog task={submitting} onClose={() => setSubmitting(null)} />}
    </>
  );
}

function SubmitDialog({ task, onClose }: { task: MyTask; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const submit = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/me/tasks/{assignmentId}/submit', {
          params: { path: { assignmentId: task.assignmentId } },
          body: { note: note.trim() || null, link: link.trim() || null },
        }),
      ),
    invalidate: [opsKeys.myTasks],
    successMessage: '已繳交，指派者會收到通知',
    toastOnError: false,
    onSuccess: onClose,
  });
  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`繳交：${task.title}`}
      description={task.link ? '請先用任務的上傳連結交檔案，再按繳交。' : undefined}
      submitLabel="繳交"
      submitting={submit.isPending}
      error={submit.error}
      onSubmit={() => submit.mutate()}
    >
      <Field label="檔案連結" htmlFor="task-link" hint="選填，例如上傳後的檔案網址">
        <Input id="task-link" type="url" value={link} onChange={(e) => setLink(e.target.value)} />
      </Field>
      <Field label="備註" htmlFor="task-note">
        <Textarea id="task-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormDialog>
  );
}
