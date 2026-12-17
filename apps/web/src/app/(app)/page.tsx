'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { NAV_GROUPS } from '@/lib/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { BranchSettingDialog } from './branch-setting-dialog';

export default function HomePage() {
  const user = useCurrentUser();
  const { current } = useBranch();
  const branchQuery = useQuery({
    queryKey: ['branches', 'current'],
    queryFn: async () => unwrap(await api.GET('/branches/current')),
  });

  const canEditSetting = canAccess(user, current.id, { roles: ['BRANCH_MANAGER'] });
  const [editingSetting, setEditingSetting] = useState(false);

  const shortcuts = NAV_GROUPS.flatMap((g) => g.items).filter(
    (item) => item.href !== '/' && item.ready && canAccess(user, current.id, item),
  );

  return (
    <>
      <PageHeader title={current.name} description={`${current.code}・${current.county}`} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center">
            <CardTitle className="text-base">分校設定</CardTitle>
            {canEditSetting && branchQuery.data && (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={() => setEditingSetting(true)}
              >
                修改
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {branchQuery.isError ? (
              <ErrorAlert error={branchQuery.error} />
            ) : !branchQuery.data ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <dl className="grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-muted-foreground">跨分校交通緩衝</dt>
                <dd>{branchQuery.data.travelBufferMinutes} 分鐘</dd>
                <dt className="text-muted-foreground">帳單繳費期限</dt>
                <dd>開單後 {branchQuery.data.invoiceDueDays} 天</dd>
              </dl>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">常用功能</CardTitle>
          </CardHeader>
          <CardContent>
            {shortcuts.length === 0 ? (
              <p className="text-sm text-muted-foreground">功能頁面陸續開放中。</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {shortcuts.map((s) => (
                  <li key={s.href}>
                    <Link href={s.href} className="text-sm underline-offset-4 hover:underline">
                      {s.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      {editingSetting && branchQuery.data && (
        <BranchSettingDialog
          branchName={current.name}
          setting={branchQuery.data}
          onClose={() => setEditingSetting(false)}
        />
      )}
    </>
  );
}
