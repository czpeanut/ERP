'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth/auth-provider';
import { PageLoading } from '@/components/common/page-loading';

/** 未登入時導向登入頁，登入後回到原本的頁面。 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { state } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (state.status !== 'unauthenticated') return;
    const query = searchParams.toString();
    const next = pathname + (query ? `?${query}` : '');
    router.replace(next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`);
  }, [state.status, pathname, searchParams, router]);

  if (state.status !== 'authenticated') return <PageLoading />;
  return <>{children}</>;
}
