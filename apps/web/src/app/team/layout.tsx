import { Suspense } from 'react';
import { PageLoading } from '@/components/common/page-loading';
import { RequireAuth } from '@/components/layout/require-auth';
import { TeamShell } from '@/components/layout/team-shell';
import { TeamProvider } from '@/lib/team/team-provider';

/** 團隊負責人的頁面：不需要分校，以目前選定的團隊為範圍。 */
export default function TeamLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RequireAuth>
        <TeamProvider>
          <TeamShell>{children}</TeamShell>
        </TeamProvider>
      </RequireAuth>
    </Suspense>
  );
}
