'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { requestContext } from '@/api/request-context';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import type { components } from '@/api/schema';
import { readStorage, STORAGE_KEYS, writeStorage } from '@/lib/storage';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageLoading } from '@/components/common/page-loading';

export type BranchSummary = components['schemas']['BranchSummaryDto'];

interface BranchContextValue {
  branches: BranchSummary[];
  current: BranchSummary;
  switchBranch(branchId: string): void;
}

const BranchContext = createContext<BranchContextValue | null>(null);

export const myBranchesQueryKey = ['me', 'branches'] as const;

/**
 * 分校切換：清單來自 `GET /me/branches`，選定的分校存在 localStorage（`erp.branchId`），
 * api client 會把它自動帶在 `x-branch-id` 標頭。
 *
 * 切換分校時清掉所有分校層級的快取（AppShell 也會以分校 ID 為 key 重新掛載頁面），
 * 避免畫面殘留上一個分校的資料。
 */
export function BranchProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    readStorage(STORAGE_KEYS.branchId),
  );

  const branchesQuery = useQuery({
    queryKey: myBranchesQueryKey,
    queryFn: async () => unwrap(await api.GET('/me/branches')),
  });

  const branches = branchesQuery.data;
  const current = branches?.find((b) => b.id === selectedId) ?? branches?.[0] ?? null;

  // 在子元件發出請求前就設定好分校標頭（子元件的請求都在這次 render 之後才開始）
  requestContext.setBranchId(current?.id ?? null);
  if (current && current.id !== selectedId && typeof window !== 'undefined') {
    writeStorage(STORAGE_KEYS.branchId, current.id);
  }

  const switchBranch = useCallback(
    (branchId: string) => {
      if (branchId === current?.id) return;
      requestContext.setBranchId(branchId);
      writeStorage(STORAGE_KEYS.branchId, branchId);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      setSelectedId(branchId);
      // 詳細頁（/students/xxx）的資料屬於上一個分校，回到該功能的列表
      const section = pathname.split('/').filter(Boolean)[0];
      if (pathname.split('/').filter(Boolean).length > 1) router.push(`/${section}`);
    },
    [current?.id, pathname, queryClient, router],
  );

  const value = useMemo(
    () => (current && branches ? { branches, current, switchBranch } : null),
    [branches, current, switchBranch],
  );

  if (branchesQuery.isPending) return <PageLoading />;
  if (branchesQuery.isError) {
    return (
      <div className="p-6">
        <ErrorAlert error={branchesQuery.error} title="無法取得分校清單" />
      </div>
    );
  }
  if (!value) {
    return <NoBranch />;
  }

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

/** 沒有分校角色：團隊負責人導向團隊頁、廠商導向廠商入口，其他人請聯絡總部。 */
function NoBranch() {
  const user = useCurrentUser();
  const router = useRouter();
  const isLeader = user.roles.some((r) => r.role === 'TEAM_LEADER');
  const isVendor = user.roles.some((r) => r.role === 'VENDOR');
  useEffect(() => {
    if (isLeader) router.replace('/team');
    else if (isVendor) router.replace('/vendor');
  }, [isLeader, isVendor, router]);
  return (
    <div className="space-y-3 p-6">
      {isLeader ? (
        <p className="text-sm">
          你的帳號沒有分校權限，團隊相關功能請到{' '}
          <Link href="/team" className="font-medium underline">
            團隊管理
          </Link>
          。
        </p>
      ) : isVendor ? (
        <p className="text-sm">
          正在前往{' '}
          <Link href="/vendor" className="font-medium underline">
            廠商入口
          </Link>
          …
        </p>
      ) : (
        <ErrorAlert title="尚未指派分校" error="你的帳號還沒有任何分校的權限，請聯絡總部管理者。" />
      )}
    </div>
  );
}

export function useBranch(): BranchContextValue {
  const ctx = useContext(BranchContext);
  if (!ctx) throw new Error('useBranch 必須在 BranchProvider 內使用');
  return ctx;
}
