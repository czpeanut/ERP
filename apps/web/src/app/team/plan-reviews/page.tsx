'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { PlanStatusBadge } from '@/components/schedule-plans/plan-status-badge';
import { Badge } from '@/components/ui/badge';
import { useTeam } from '@/lib/team/team-provider';

/** 團隊校稿：總部送團隊校稿後，各分校版本中有本團隊講師的課表。 */
export default function TeamPlanReviewsPage() {
  const { current, teamHeader } = useTeam();
  const reviews = useQuery({
    queryKey: ['team', current.id, 'plan-reviews'],
    queryFn: async () =>
      unwrap(await api.GET('/team/plan-reviews', { params: { header: teamHeader } })),
  });

  return (
    <>
      <PageHeader
        title="課表校稿"
        description="勾選「講師校稿」後講師才看得到課表；講師回覆後勾選「校稿完成」。"
      />
      <DataTable
        aria-label="團隊校稿"
        rows={reviews.data}
        rowKey={(r) => r.plan.id}
        loading={reviews.isPending}
        error={reviews.error}
        empty="目前沒有需要校稿的課表"
        columns={[
          {
            header: '課表版本',
            cell: (r) => (
              <Link href={`/team/plan-reviews/${r.plan.id}`} className="hover:underline">
                <span className="font-mono">{r.plan.term}</span> {r.plan.branchName}
              </Link>
            ),
          },
          { header: '版本狀態', cell: (r) => <PlanStatusBadge status={r.plan.status} /> },
          {
            header: '講師回覆',
            cell: (r) =>
              `${r.review.teachers.filter((t) => t.reply).length} / ${r.review.teachers.length}`,
          },
          {
            header: '進度',
            cell: (r) =>
              r.review.completedAt ? (
                <Badge>校稿完成</Badge>
              ) : r.review.teacherReviewOpenedAt ? (
                <Badge variant="secondary">講師校稿中</Badge>
              ) : (
                <Badge variant="outline">待開放講師校稿</Badge>
              ),
          },
        ]}
      />
    </>
  );
}
