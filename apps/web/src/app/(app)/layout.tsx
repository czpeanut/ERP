import { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { RequireAuth } from '@/components/layout/require-auth';
import { PageLoading } from '@/components/common/page-loading';
import { BranchProvider } from '@/lib/branch/branch-provider';

/** 需要登入的頁面。資料都在瀏覽器端以目前使用者與分校身分取得。 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RequireAuth>
        <BranchProvider>
          <AppShell>{children}</AppShell>
        </BranchProvider>
      </RequireAuth>
    </Suspense>
  );
}
