'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Plus } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { PdfButton } from '@/components/common/pdf-button';
import { ClassStatusBadge } from '@/components/common/status-badge';
import { PlanComments } from '@/components/schedule-plans/plan-comments';
import { PlanStatusBadge, PlanStepper } from '@/components/schedule-plans/plan-status-badge';
import { PreferenceGrid } from '@/components/schedule-plans/preference-grid';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess, isHqAdmin } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { formatDateTime, formatMinuteOfDay, formatWeekday } from '@/lib/format';
import { gradeLabel, planKeys, type SchedulePlanDetail } from '@/lib/schedule-plans';
import { useApiMutation } from '@/lib/use-api-mutation';
import { ClassFormDialog } from '../../classes/class-form-dialog';
import { UpgradeDialog } from './upgrade-dialog';

type Action = 'submit-branch-review' | 'submit-team-review' | 'finalize' | 'reopen' | 'delete';

const ACTION_TEXT: Record<Action, { title: string; description: string; done: string }> = {
  'submit-branch-review': {
    title: '送班部校稿',
    description: '送出後版本內的班級與排課規則鎖定，分校只能寫校稿意見。',
    done: '已送班部校稿',
  },
  'submit-team-review': {
    title: '送團隊校稿',
    description: '各團隊負責人會收到自己團隊講師的課表，勾選講師校稿後講師才看得到。',
    done: '已送團隊校稿',
  },
  finalize: {
    title: '定稿',
    description: '定稿後講師看到正式課表，各班可以展開課堂。',
    done: '已定稿',
  },
  reopen: {
    title: '退回排課中',
    description: '退回後可以修改班級與排課規則；團隊校稿紀錄與講師回覆會清除，校稿意見保留。',
    done: '已退回排課中',
  },
  delete: { title: '刪除版本', description: '只能刪除沒有班級的版本。', done: '已刪除課表版本' },
};

export default function SchedulePlanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = useCurrentUser();
  const { current } = useBranch();
  const hq = isHqAdmin(user);
  const office = canAccess(user, current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const [confirm, setConfirm] = useState<Action | null>(null);
  const [addingClass, setAddingClass] = useState(false);
  const [upgrading, setUpgrading] = useState(false);

  const plan = useQuery({
    queryKey: planKeys.detail(id),
    queryFn: async () =>
      unwrap(await api.GET('/schedule-plans/{id}', { params: { path: { id } } })),
  });
  const classes = useQuery({
    queryKey: ['classes', { planId: id }],
    queryFn: async () =>
      unwrap(await api.GET('/classes', { params: { query: { planId: id, pageSize: 100 } } })).items,
  });

  const act = useApiMutation({
    mutationFn: async (action: Action) => {
      const params = { params: { path: { id } } };
      switch (action) {
        case 'submit-branch-review':
          return unwrap(await api.POST('/schedule-plans/{id}/submit-branch-review', params));
        case 'submit-team-review':
          return unwrap(await api.POST('/schedule-plans/{id}/submit-team-review', params));
        case 'finalize':
          return unwrap(await api.POST('/schedule-plans/{id}/finalize', params));
        case 'reopen':
          return unwrap(await api.POST('/schedule-plans/{id}/reopen', params));
        case 'delete':
          return unwrap(await api.DELETE('/schedule-plans/{id}', params));
      }
    },
    invalidate: [planKeys.all],
    onSuccess: (_, action) => {
      toast.success(ACTION_TEXT[action].done);
      if (action === 'delete') router.replace('/schedule-plans');
    },
  });

  const savePreferences = useApiMutation({
    mutationFn: async (items: SchedulePlanDetail['preferences']) =>
      unwrap(
        await api.PUT('/schedule-plans/{id}/preferences', {
          params: { path: { id } },
          body: { items },
        }),
      ),
    invalidate: [planKeys.detail(id)],
    successMessage: '已儲存排課意願',
  });

  const comment = useApiMutation({
    mutationFn: async (input: { body: string; reset: () => void }) =>
      unwrap(
        await api.POST('/schedule-plans/{id}/comments', {
          params: { path: { id } },
          body: { body: input.body },
        }),
      ),
    invalidate: [planKeys.detail(id)],
    toastOnError: false,
    onSuccess: (_, input) => input.reset(),
  });

  if (plan.isPending) return <PageLoading />;
  if (plan.isError) {
    return (
      <>
        <BackLink />
        <ErrorAlert error={plan.error} />
      </>
    );
  }
  const p = plan.data;
  const drafting = p.status === 'DRAFTING';
  const reviewing = p.status === 'BRANCH_REVIEW' || p.status === 'TEAM_REVIEW';

  return (
    <>
      <BackLink />
      <PageHeader
        title={p.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{p.term}</span>・{p.branchName}
            <PlanStatusBadge status={p.status} />
          </span>
        }
        actions={
          hq && (
            <>
              {drafting && p.classCount === 0 && (
                <Button variant="outline" onClick={() => setConfirm('delete')}>
                  刪除
                </Button>
              )}
              {reviewing && (
                <Button variant="outline" onClick={() => setConfirm('reopen')}>
                  退回排課中
                </Button>
              )}
              {drafting && (
                <Button onClick={() => setConfirm('submit-branch-review')}>送班部校稿</Button>
              )}
              {p.status === 'BRANCH_REVIEW' && (
                <Button onClick={() => setConfirm('submit-team-review')}>送團隊校稿</Button>
              )}
              {p.status === 'TEAM_REVIEW' && (
                <Button
                  onClick={() => setConfirm('finalize')}
                  disabled={p.teamReviews.some((r) => !r.completedAt)}
                  title={
                    p.teamReviews.some((r) => !r.completedAt) ? '還有團隊尚未完成校稿' : undefined
                  }
                >
                  定稿
                </Button>
              )}
              {p.status === 'FINALIZED' && (
                <Button onClick={() => setUpgrading(true)}>升級到下一學年</Button>
              )}
            </>
          )
        }
      />
      <div className="mb-6">
        <PlanStepper status={p.status} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-8">
          {p.roomShortages.length > 0 && (
            <Alert variant="destructive">
              <AlertTitle>教室不足</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {p.roomShortages.map((s) => (
                    <li key={`${s.weekday}-${s.startMinute}`}>
                      {formatWeekday(s.weekday)} {formatMinuteOfDay(s.startMinute)}–
                      {formatMinuteOfDay(s.endMinute)}：同時 {s.needed} 班上課，只有 {s.available}{' '}
                      間教室
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          <section aria-labelledby="plan-classes">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 id="plan-classes" className="text-lg font-semibold">
                  班級
                </h2>
                <p className="text-sm text-muted-foreground">
                  {drafting
                    ? hq
                      ? '排課中：在班級頁設定排課規則。'
                      : '排課中：由總部排課。'
                    : '版本已送出校稿，班級與排課規則鎖定。'}
                </p>
              </div>
              {hq && drafting && (
                <Button variant="outline" onClick={() => setAddingClass(true)}>
                  <Plus className="size-4" />
                  新增班級
                </Button>
              )}
            </div>
            <DataTable
              aria-label="版本內的班級"
              rows={classes.data}
              rowKey={(c) => c.id}
              loading={classes.isPending}
              error={classes.error}
              empty="版本內還沒有班級"
              columns={[
                {
                  header: '代碼',
                  cell: (c) => (
                    <Link href={`/classes/${c.id}`} className="font-mono hover:underline">
                      {c.code}
                    </Link>
                  ),
                },
                { header: '名稱', cell: (c) => c.name },
                { header: '年級', cell: (c) => gradeLabel(c.schoolLevel, c.grade) ?? '—' },
                { header: '人數上限', align: 'right', cell: (c) => c.capacity },
                { header: '狀態', cell: (c) => <ClassStatusBadge status={c.status} /> },
              ]}
            />
          </section>

          <section aria-labelledby="plan-prefs">
            <h2 id="plan-prefs" className="text-lg font-semibold">
              排課意願
            </h2>
            <p className="mb-3 text-sm text-muted-foreground">
              {drafting && office
                ? '分校填寫各時段是否願意排課，排課中可以修改。'
                : '分校填寫的各時段意願。'}
            </p>
            <PreferenceGrid
              key={JSON.stringify(p.preferences)}
              preferences={p.preferences}
              editable={drafting && office}
              saving={savePreferences.isPending}
              onSave={(items) => savePreferences.mutate(items)}
            />
          </section>

          {p.status === 'FINALIZED' && office && (
            <section aria-labelledby="plan-docs">
              <h2 id="plan-docs" className="text-lg font-semibold">
                定稿文件
              </h2>
              <p className="mb-3 text-sm text-muted-foreground">
                分校課表含講師聯絡方式；邀課函含班主任聯絡方式，可列印或另存後寄給講師。
              </p>
              <div className="flex flex-wrap gap-2">
                <PdfButton
                  label="分校課表 PDF"
                  variant="default"
                  fetchPdf={() =>
                    api.GET('/schedule-plans/{id}/timetable-pdf', {
                      params: { path: { id } },
                      parseAs: 'blob',
                    })
                  }
                />
                {p.teachers.map((t) => (
                  <PdfButton
                    key={t.teacherId}
                    label={`${t.name} 邀課函`}
                    fetchPdf={() =>
                      api.GET('/schedule-plans/{id}/invitations/{teacherId}/pdf', {
                        params: { path: { id, teacherId: t.teacherId } },
                        parseAs: 'blob',
                      })
                    }
                  />
                ))}
              </div>
            </section>
          )}

          {p.teamReviews.length > 0 && (
            <section aria-labelledby="plan-teams">
              <h2 id="plan-teams" className="mb-3 text-lg font-semibold">
                團隊校稿
              </h2>
              <DataTable
                aria-label="團隊校稿"
                rows={p.teamReviews}
                rowKey={(r) => r.teamId}
                columns={[
                  {
                    header: '團隊',
                    cell: (r) => (
                      <div>
                        <div className="font-medium">{r.teamName}</div>
                        <div className="text-xs text-muted-foreground">
                          負責人：{r.leaderName ?? '未設定'}
                        </div>
                      </div>
                    ),
                  },
                  {
                    header: '講師校稿',
                    cell: (r) =>
                      r.teacherReviewOpenedAt ? (
                        <Badge variant="secondary">已開放</Badge>
                      ) : (
                        <span className="text-muted-foreground">未開放</span>
                      ),
                  },
                  {
                    header: '講師回覆',
                    cell: (r) =>
                      r.teachers.length === 0 ? (
                        '—'
                      ) : (
                        <ul className="space-y-1 text-sm">
                          {r.teachers.map((t) => (
                            <li key={t.teacherId}>
                              <span className="font-medium">{t.teacherName}</span>：
                              {t.reply ?? <span className="text-muted-foreground">尚未回覆</span>}
                            </li>
                          ))}
                        </ul>
                      ),
                  },
                  {
                    header: '校稿完成',
                    cell: (r) =>
                      r.completedAt ? (
                        <div className="text-sm">
                          <Badge>完成</Badge>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {r.completedByName}・{formatDateTime(r.completedAt)}
                          </div>
                          {r.note && <div className="mt-1 text-xs">{r.note}</div>}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">進行中</span>
                      ),
                  },
                ]}
              />
            </section>
          )}
        </div>

        <aside>
          <PlanComments
            comments={p.comments}
            canWrite={reviewing}
            submitting={comment.isPending}
            error={comment.error}
            onSubmit={(body, reset) => comment.mutate({ body, reset })}
          />
        </aside>
      </div>

      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={() => setConfirm(null)}
          title={ACTION_TEXT[confirm].title}
          description={ACTION_TEXT[confirm].description}
          confirmLabel={ACTION_TEXT[confirm].title}
          destructive={confirm === 'delete'}
          onConfirm={() => act.mutate(confirm)}
        />
      )}
      {addingClass && (
        <ClassFormDialog
          klass={null}
          defaults={{ planId: p.id }}
          onClose={() => setAddingClass(false)}
          onSaved={() => void classes.refetch()}
        />
      )}
      {upgrading && <UpgradeDialog plan={p} onClose={() => setUpgrading(false)} />}
    </>
  );
}

function BackLink() {
  return (
    <Link
      href="/schedule-plans"
      className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      課表版本
    </Link>
  );
}
