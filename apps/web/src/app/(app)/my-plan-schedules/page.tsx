'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { PdfButton } from '@/components/common/pdf-button';
import { PlanEntriesTable } from '@/components/schedule-plans/plan-entries-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTime } from '@/lib/format';
import { TEACHER_VIEW_LABELS } from '@/lib/schedule-plans';
import { useApiMutation } from '@/lib/use-api-mutation';

type PlanSchedule = components['schemas']['TeacherPlanScheduleDto'];

const KEY = ['me', 'plan-schedules'];

/** 講師校稿：團隊負責人開放講師校稿後看得到課表並回覆；其他時候顯示「排課中」。 */
export default function MyPlanSchedulesPage() {
  const plans = useQuery({
    queryKey: KEY,
    queryFn: async () => unwrap(await api.GET('/me/plan-schedules')),
  });

  return (
    <>
      <PageHeader
        title="我的課表校稿"
        description="各分校每學期的課表；開放講師校稿後可以回覆意見。"
      />
      {plans.isPending ? (
        <PageLoading />
      ) : plans.isError ? (
        <ErrorAlert error={plans.error} />
      ) : plans.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">目前沒有排到你的課表。</p>
      ) : (
        <div className="space-y-6">
          {plans.data.map((p) => (
            <PlanCard key={p.planId} plan={p} />
          ))}
        </div>
      )}
    </>
  );
}

function PlanCard({ plan }: { plan: PlanSchedule }) {
  const [reply, setReply] = useState(plan.reply ?? '');
  const save = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/me/plan-schedules/{planId}/reply', {
          params: { path: { planId: plan.planId } },
          body: { reply: reply.trim() },
        }),
      ),
    invalidate: [KEY],
    successMessage: '已送出回覆',
    toastOnError: false,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <span className="font-mono">{plan.term}</span>
          {plan.branchName}
          <Badge variant={plan.view === 'DRAFTING' ? 'outline' : 'secondary'}>
            {TEACHER_VIEW_LABELS[plan.view]}
          </Badge>
          {plan.view === 'FINALIZED' && (
            <span className="ml-auto">
              <PdfButton
                label="邀課函"
                fetchPdf={() =>
                  api.GET('/me/plan-schedules/{planId}/invitation-pdf', {
                    params: { path: { planId: plan.planId } },
                    parseAs: 'blob',
                  })
                }
              />
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {plan.view === 'DRAFTING' ? (
          <p className="text-sm text-muted-foreground">排課中，開放講師校稿後就會看到課表。</p>
        ) : (
          <PlanEntriesTable
            label={`${plan.term} ${plan.branchName} 的課`}
            entries={plan.entries}
            showTeacher={false}
          />
        )}
        {plan.canReply ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reply.trim()) save.mutate();
            }}
          >
            <Textarea
              aria-label="校稿回覆"
              placeholder="例如：週三晚上可以，週五請改到週四"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows={3}
            />
            {save.error && <ErrorAlert error={save.error} />}
            <div className="flex items-center gap-3">
              <Button type="submit" size="sm" disabled={save.isPending || !reply.trim()}>
                {plan.reply ? '更新回覆' : '送出回覆'}
              </Button>
              {plan.repliedAt && (
                <span className="text-xs text-muted-foreground">
                  上次回覆：{formatDateTime(plan.repliedAt)}
                </span>
              )}
            </div>
          </form>
        ) : (
          plan.reply && (
            <p className="text-sm">
              <span className="text-muted-foreground">我的回覆：</span>
              {plan.reply}
            </p>
          )
        )}
      </CardContent>
    </Card>
  );
}
