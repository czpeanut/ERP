'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { OptionSelect, useTeacherOptions } from '@/components/common/entity-selects';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { useListParams } from '@/lib/use-list-params';
import { AvailabilityExceptions } from './availability-exceptions';
import { WeeklyRules } from './weekly-rules';

/**
 * 老師可授課時段。行政、主任、總部可選任一位老師；只有老師角色的人看到自己的（`GET /me/teacher`）。
 */
export default function AvailabilityPage() {
  const user = useCurrentUser();
  const { current } = useBranch();
  const isOffice = canAccess(user, current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const { values, update } = useListParams(['teacher'] as const);

  const teachers = useTeacherOptions(isOffice);
  const me = useQuery({
    queryKey: ['me', 'teacher'],
    queryFn: async () => unwrap(await api.GET('/me/teacher')),
    enabled: !isOffice,
  });

  const teacherId = isOffice ? values.teacher : me.data?.id;
  const teacherName = isOffice
    ? teachers.data?.find((t) => t.id === teacherId)?.name
    : me.data?.name;

  return (
    <>
      <PageHeader
        title="可授課時段"
        description="每週固定時段：在日曆上拖拉新增，拖動或拉邊調整，點一下編輯或刪除。特定日期請假或加開請用最下方的例外。"
        actions={
          isOffice && (
            <OptionSelect
              aria-label="選擇老師"
              className="w-56"
              value={values.teacher}
              onChange={(teacher) => update({ teacher })}
              loading={teachers.isPending}
              placeholder="選擇老師"
              options={(teachers.data ?? []).map((t) => ({ id: t.id, label: t.name }))}
            />
          )
        }
      />
      {!isOffice && me.isPending ? (
        <PageLoading />
      ) : !isOffice && me.isError ? (
        <ErrorAlert error={me.error} title="找不到你的老師資料" />
      ) : !teacherId ? (
        <p className="rounded-md border bg-background p-6 text-center text-sm text-muted-foreground">
          請先選擇老師
        </p>
      ) : (
        <div key={teacherId} className="space-y-8">
          <WeeklyRules teacherId={teacherId} teacherName={teacherName ?? ''} />
          <AvailabilityExceptions teacherId={teacherId} />
        </div>
      )}
    </>
  );
}
