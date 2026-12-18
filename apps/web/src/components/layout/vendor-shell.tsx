'use client';

import { useQuery } from '@tanstack/react-query';
import { Truck } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageLoading } from '@/components/common/page-loading';
import { ROLE_LABELS } from '@/lib/labels';
import { NotificationBell } from './notification-bell';
import { UserMenu } from './user-menu';

/** 廠商入口的版面：廠商帳號只看得到自己廠商的叫書單。 */
export function VendorShell({ children }: { children: React.ReactNode }) {
  const vendor = useQuery({
    queryKey: ['me', 'vendor'],
    queryFn: async () => unwrap(await api.GET('/vendor/me')),
    retry: false,
  });

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center gap-3 border-b bg-background px-4">
        <Link href="/vendor" className="font-semibold">
          廠商入口
        </Link>
        {vendor.data && (
          <span className="flex items-center gap-2 text-sm">
            <Truck className="size-4 text-muted-foreground" />
            {vendor.data.name}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <NotificationBell />
          <UserMenu roleText={ROLE_LABELS.VENDOR} />
        </div>
      </header>
      <main className="flex-1 p-4 md:p-6">
        {vendor.isPending ? (
          <PageLoading />
        ) : vendor.error ? (
          <ErrorAlert title="無法進入廠商入口" error={vendor.error} />
        ) : (
          children
        )}
      </main>
    </div>
  );
}
