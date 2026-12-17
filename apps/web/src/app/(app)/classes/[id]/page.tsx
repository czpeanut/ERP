'use client';

import type { EnrollmentStatus } from '@erp/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Pencil, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { PaginationBar } from '@/components/common/pagination-bar';
import { ClassStatusBadge, EnrollmentStatusBadge } from '@/components/common/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess, isHqAdmin } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { formatDate, formatDateTime } from '@/lib/format';
import { ENROLLMENT_STATUS_LABELS } from '@/lib/labels';
import { gradeLabel, planKeys } from '@/lib/schedule-plans';
import { PlanStatusBadge } from '@/components/schedule-plans/plan-status-badge';
import { useApiMutation } from '@/lib/use-api-mutation';
import { useListParams } from '@/lib/use-list-params';
import { ClassFormDialog } from '../class-form-dialog';
import { ClassScheduleSection } from './class-schedule-section';
import { EnrollDialog } from './enroll-dialog';
import { FeePlanSection } from './fee-plan-section';
import { WithdrawDialog } from './withdraw-dialog';

type Enrollment = components['schemas']['EnrollmentDto'];

const PAGE_SIZE = 50;
const ALL = 'ALL';

type Confirm = 'open' | 'close' | 'delete' | 'carry-over' | null;

export default function ClassDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { current } = useBranch();
  const user = useCurrentUser();
  const canEdit = canAccess(user, current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const { page, values, update } = useListParams(['status'] as const);
  // 預設只看在讀的學生
  const status = (values.status === ALL ? undefined : values.status || 'ACTIVE') as
    EnrollmentStatus | undefined;

  const [editing, setEditing] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [withdrawing, setWithdrawing] = useState<Enrollment | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const classQuery = useQuery({
    queryKey: ['classes', id],
    queryFn: async () => unwrap(await api.GET('/classes/{id}', { params: { path: { id } } })),
  });

  const planId = classQuery.data?.planId ?? null;
  const plan = useQuery({
    queryKey: planKeys.detail(planId ?? ''),
    queryFn: async () =>
      unwrap(await api.GET('/schedule-plans/{id}', { params: { path: { id: planId! } } })),
    enabled: planId !== null,
  });

  const enrollments = useQuery({
    queryKey: ['enrollments', { classId: id, page, status }],
    queryFn: async () =>
      unwrap(
        await api.GET('/classes/{classId}/enrollments', {
          params: { path: { classId: id }, query: { page, pageSize: PAGE_SIZE, status } },
        }),
      ),
  });

  const transition = useApiMutation({
    mutationFn: async (action: 'open' | 'close') =>
      unwrap(
        action === 'open'
          ? await api.POST('/classes/{id}/open', { params: { path: { id } } })
          : await api.POST('/classes/{id}/close', { params: { path: { id } } }),
      ),
    invalidate: [['classes']],
    successMessage: (c) => (c.status === 'OPEN' ? '已開班' : '已結業'),
  });

  const carryOver = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/classes/{classId}/enrollments/carry-over', {
          params: { path: { classId: id } },
        }),
      ),
    invalidate: [['classes'], ['enrollments']],
    onSuccess: (r) => {
      const msg = `已結轉 ${r.enrolled.length} 位學生`;
      if (r.skipped.length === 0) toast.success(msg);
      else
        toast.warning(`${msg}，${r.skipped.length} 位未結轉`, {
          description: r.skipped.map((s) => `${s.studentName}：${s.reason}`).join('\n'),
          duration: 15_000,
        });
    },
  });

  const remove = useApiMutation({
    mutationFn: async () => unwrap(await api.DELETE('/classes/{id}', { params: { path: { id } } })),
    invalidate: [['classes']],
    successMessage: '已刪除班級',
    onSuccess: () => router.replace('/classes'),
  });

  if (classQuery.isPending) return <PageLoading />;
  if (classQuery.isError) {
    return (
      <>
        <BackLink />
        <ErrorAlert error={classQuery.error} />
      </>
    );
  }

  const klass = classQuery.data;
  const closed = klass.status === 'CLOSED';
  // 課表版本內的班級：排課中只有總部能改班級資料與排課規則，送出校稿後鎖定
  const planStatus = plan.data?.status ?? null;
  const canEditClass = klass.planId ? isHqAdmin(user) && planStatus === 'DRAFTING' : canEdit;
  const full = klass.activeEnrollmentCount >= klass.capacity;

  return (
    <>
      <BackLink />
      <PageHeader
        title={klass.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{klass.code}</span>・{klass.course.name}
            <ClassStatusBadge status={klass.status} />
          </span>
        }
        actions={
          canEdit && (
            <>
              {!closed && canEditClass && (
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <Pencil className="size-4" />
                  編輯
                </Button>
              )}
              {klass.status === 'PLANNED' && (
                <>
                  {canEditClass && (
                    <Button variant="outline" onClick={() => setConfirm('delete')}>
                      刪除
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setConfirm('open')}>
                    開班
                  </Button>
                </>
              )}
              {klass.status === 'OPEN' && (
                <Button variant="outline" onClick={() => setConfirm('close')}>
                  結業
                </Button>
              )}
              {klass.previousClassId && klass.status === 'OPEN' && (
                <Button variant="outline" onClick={() => setConfirm('carry-over')}>
                  結轉學生
                </Button>
              )}
              {!closed && (
                <Button
                  onClick={() => setEnrolling(true)}
                  disabled={full || klass.status !== 'OPEN'}
                  title={klass.status !== 'OPEN' ? '開班後才能報名' : full ? '已額滿' : undefined}
                >
                  <UserPlus className="size-4" />
                  報名
                </Button>
              )}
            </>
          )
        }
      />

      <Card className="mb-6">
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            <Info
              label="期間"
              value={`${formatDate(klass.termStart)} – ${formatDate(klass.termEnd)}`}
            />
            <Info label="總堂數" value={`${klass.totalSessions} 堂`} />
            <Info
              label="在讀／上限"
              value={
                <span className={full ? 'text-amber-700' : undefined}>
                  {klass.activeEnrollmentCount} / {klass.capacity} 人{full && '（已額滿）'}
                </span>
              }
            />
            <Info label="課程代碼" value={<span className="font-mono">{klass.course.code}</span>} />
            {klass.grade && (
              <Info label="年級" value={gradeLabel(klass.schoolLevel, klass.grade)} />
            )}
            {klass.planId && (
              <Info
                label="課表版本"
                value={
                  plan.data ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Link href={`/schedule-plans/${plan.data.id}`} className="hover:underline">
                        {plan.data.term} {plan.data.name}
                      </Link>
                      <PlanStatusBadge status={plan.data.status} />
                    </span>
                  ) : (
                    '…'
                  )
                }
              />
            )}
          </dl>
        </CardContent>
      </Card>

      <ClassScheduleSection
        klass={klass}
        canEdit={canEdit}
        canEditRules={canEditClass}
        planStatus={klass.planId ? planStatus : undefined}
      />

      <FeePlanSection klass={klass} canEdit={canEdit} />

      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">學生名單</h2>
        <Select
          value={status ?? ALL}
          onValueChange={(v) => update({ status: v === 'ACTIVE' ? null : v })}
        >
          <SelectTrigger className="w-36" aria-label="報名狀態">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>全部</SelectItem>
            {(Object.keys(ENROLLMENT_STATUS_LABELS) as EnrollmentStatus[]).map((s) => (
              <SelectItem key={s} value={s}>
                {ENROLLMENT_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DataTable
        aria-label="學生名單"
        rows={enrollments.data?.items}
        rowKey={(e) => e.id}
        loading={enrollments.isPending}
        error={enrollments.error}
        empty={status === 'ACTIVE' ? '目前沒有在讀的學生' : '沒有符合條件的報名'}
        columns={[
          { header: '學號', cell: (e) => <span className="font-mono">{e.studentCode}</span> },
          { header: '姓名', cell: (e) => e.studentName },
          {
            header: '開始堂次',
            cell: (e) =>
              e.startSessionSeq > 1 ? (
                <span className="flex items-center gap-2">
                  第 {e.startSessionSeq} 堂<Badge variant="outline">插班</Badge>
                </span>
              ) : (
                '第 1 堂'
              ),
          },
          { header: '報名時間', cell: (e) => formatDateTime(e.enrolledAt) },
          { header: '狀態', cell: (e) => <EnrollmentStatusBadge status={e.status} /> },
          {
            header: '結束時間',
            cell: (e) => (e.endedAt ? formatDateTime(e.endedAt) : '—'),
          },
          ...(canEdit && !closed
            ? [
                {
                  header: <span className="sr-only">操作</span>,
                  align: 'right' as const,
                  cell: (e: Enrollment) =>
                    e.status === 'ACTIVE' || e.status === 'SUSPENDED' ? (
                      <Button variant="ghost" size="sm" onClick={() => setWithdrawing(e)}>
                        退班
                      </Button>
                    ) : null,
                },
              ]
            : []),
        ]}
      />
      {enrollments.data && enrollments.data.total > PAGE_SIZE && (
        <PaginationBar
          page={enrollments.data.page}
          pageSize={enrollments.data.pageSize}
          total={enrollments.data.total}
          onPageChange={(p) => update({ page: p })}
        />
      )}

      {editing && <ClassFormDialog klass={klass} onClose={() => setEditing(false)} />}
      {enrolling && <EnrollDialog klass={klass} onClose={() => setEnrolling(false)} />}
      {withdrawing && (
        <WithdrawDialog enrollment={withdrawing} onClose={() => setWithdrawing(null)} />
      )}
      <ConfirmDialog
        open={confirm === 'open'}
        onOpenChange={() => setConfirm(null)}
        title="開班"
        description="開班後即開始上課，班級狀態改為「開課中」。"
        confirmLabel="開班"
        onConfirm={() => transition.mutate('open')}
      />
      <ConfirmDialog
        open={confirm === 'close'}
        onOpenChange={() => setConfirm(null)}
        title="結業"
        description="結業後不能再報名、退班或修改班級資料。"
        confirmLabel="結業"
        destructive
        onConfirm={() => transition.mutate('close')}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={() => setConfirm(null)}
        title="刪除班級"
        description="只能刪除尚未開班、沒有報名紀錄的班級。刪除後無法復原。"
        confirmLabel="刪除"
        destructive
        onConfirm={() => remove.mutate()}
      />
      <ConfirmDialog
        open={confirm === 'carry-over'}
        onOpenChange={() => setConfirm(null)}
        title="結轉學生"
        description="把上一學年班級在讀或已結業的學生報名到這個班級（從第 1 堂開始），每位學生會依預設收費方案產生帳單。已報名或額滿的學生會略過。"
        confirmLabel="結轉"
        onConfirm={() => carryOver.mutate()}
      />
    </>
  );
}

function BackLink() {
  return (
    <Link
      href="/classes"
      className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      班級列表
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
