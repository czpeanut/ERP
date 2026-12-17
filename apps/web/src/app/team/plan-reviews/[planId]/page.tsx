'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { PlanComments } from '@/components/schedule-plans/plan-comments';
import { PlanEntriesTable } from '@/components/schedule-plans/plan-entries-table';
import { PlanStatusBadge } from '@/components/schedule-plans/plan-status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/format';
import { useTeam } from '@/lib/team/team-provider';
import { useApiMutation } from '@/lib/use-api-mutation';

/**
 * 團隊校稿的一份課表：左邊是這間分校版本中團隊講師的課，右邊是同學期其他分校的課，可以對照。
 */
export default function TeamPlanReviewPage() {
  const { planId } = useParams<{ planId: string }>();
  const { current, teamHeader } = useTeam();
  const [confirm, setConfirm] = useState<'open' | 'complete' | null>(null);
  const [note, setNote] = useState('');
  const key = ['team', current.id, 'plan-reviews'];

  const detail = useQuery({
    queryKey: [...key, planId],
    queryFn: async () =>
      unwrap(
        await api.GET('/team/plan-reviews/{planId}', {
          params: { header: teamHeader, path: { planId } },
        }),
      ),
  });

  const act = useApiMutation({
    mutationFn: async (action: 'open' | 'complete') => {
      const params = { header: teamHeader, path: { planId } };
      return action === 'open'
        ? unwrap(await api.POST('/team/plan-reviews/{planId}/open-teacher-review', { params }))
        : unwrap(
            await api.POST('/team/plan-reviews/{planId}/complete', {
              params,
              body: { note: note.trim() || null },
            }),
          );
    },
    invalidate: [key],
    successMessage: (r) => (r.review.completedAt ? '已完成校稿' : '已開放講師校稿'),
  });

  const comment = useApiMutation({
    mutationFn: async (input: { body: string; reset: () => void }) =>
      unwrap(
        await api.POST('/team/plan-reviews/{planId}/comments', {
          params: { header: teamHeader, path: { planId } },
          body: { body: input.body },
        }),
      ),
    invalidate: [key],
    toastOnError: false,
    onSuccess: (_, input) => input.reset(),
  });

  if (detail.isPending) return <PageLoading />;
  if (detail.isError) {
    return (
      <>
        <BackLink />
        <ErrorAlert error={detail.error} />
      </>
    );
  }
  const { plan, review, entries, otherEntries, comments } = detail.data;
  const inReview = plan.status === 'TEAM_REVIEW' && !review.completedAt;

  return (
    <>
      <BackLink />
      <PageHeader
        title={`${plan.branchName} ${plan.name}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{plan.term}</span>
            <PlanStatusBadge status={plan.status} />
            {review.completedAt ? (
              <Badge>校稿完成</Badge>
            ) : review.teacherReviewOpenedAt ? (
              <Badge variant="secondary">講師校稿中</Badge>
            ) : null}
          </span>
        }
        actions={
          inReview && (
            <>
              {!review.teacherReviewOpenedAt && (
                <Button variant="outline" onClick={() => setConfirm('open')}>
                  勾選講師校稿
                </Button>
              )}
              <Button onClick={() => setConfirm('complete')}>勾選校稿完成</Button>
            </>
          )
        }
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="entries-title" className="min-w-0">
          <h2 id="entries-title" className="mb-3 text-lg font-semibold">
            {plan.branchName} 的課
          </h2>
          <PlanEntriesTable label="這份課表中團隊講師的課" entries={entries} />
        </section>
        <section aria-labelledby="other-title" className="min-w-0">
          <h2 id="other-title" className="mb-3 text-lg font-semibold">
            同學期其他分校
          </h2>
          <PlanEntriesTable
            label="同學期其他分校的課"
            entries={otherEntries}
            showBranch
            empty="這些講師在其他分校沒有課"
          />
        </section>
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <section aria-labelledby="replies-title">
          <h2 id="replies-title" className="mb-3 text-lg font-semibold">
            講師回覆
          </h2>
          <DataTable
            aria-label="講師回覆"
            rows={review.teachers}
            rowKey={(t) => t.teacherId}
            empty="這份課表沒有本團隊的講師"
            columns={[
              { header: '講師', cell: (t) => t.teacherName },
              {
                header: '回覆',
                cell: (t) =>
                  t.reply ? (
                    <span className="whitespace-pre-wrap">{t.reply}</span>
                  ) : (
                    <span className="text-muted-foreground">
                      {review.teacherReviewOpenedAt ? '尚未回覆' : '尚未開放'}
                    </span>
                  ),
              },
              {
                header: '時間',
                cell: (t) => (t.repliedAt ? formatDateTime(t.repliedAt) : '—'),
              },
            ]}
          />
          {review.completedAt && (
            <p className="mt-3 text-sm text-muted-foreground">
              {review.completedByName} 於 {formatDateTime(review.completedAt)} 完成校稿
              {review.note ? `：${review.note}` : ''}
            </p>
          )}
        </section>
        <PlanComments
          comments={comments}
          canWrite={plan.status === 'TEAM_REVIEW'}
          submitting={comment.isPending}
          error={comment.error}
          onSubmit={(body, reset) => comment.mutate({ body, reset })}
        />
      </div>

      <ConfirmDialog
        open={confirm === 'open'}
        onOpenChange={() => setConfirm(null)}
        title="勾選講師校稿"
        description="勾選後團隊講師看得到這份課表並可以回覆。"
        confirmLabel="開放講師校稿"
        onConfirm={() => act.mutate('open')}
      />
      {confirm === 'complete' && (
        <CompleteDialog
          note={note}
          onNoteChange={setNote}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            act.mutate('complete');
            setConfirm(null);
          }}
        />
      )}
    </>
  );
}

function CompleteDialog({
  note,
  onNoteChange,
  onClose,
  onConfirm,
}: {
  note: string;
  onNoteChange: (v: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open
      onOpenChange={onClose}
      title="勾選校稿完成"
      description={
        <span className="block space-y-2">
          <span className="block">完成後講師不能再回覆，總部會看到回覆狀況。</span>
          <Textarea
            aria-label="給總部的備註"
            placeholder="給總部的備註（選填）"
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
          />
        </span>
      }
      confirmLabel="校稿完成"
      onConfirm={onConfirm}
    />
  );
}

function BackLink() {
  return (
    <Link
      href="/team/plan-reviews"
      className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      課表校稿
    </Link>
  );
}
