import { Suspense } from 'react';
import { PageLoading } from '@/components/common/page-loading';
import { RequireAuth } from '@/components/layout/require-auth';
import { VendorShell } from '@/components/layout/vendor-shell';

/** 廠商入口：不需要分校。 */
export default function VendorLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <RequireAuth>
        <VendorShell>{children}</VendorShell>
      </RequireAuth>
    </Suspense>
  );
}
