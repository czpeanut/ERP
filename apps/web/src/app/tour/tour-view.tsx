'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SHOW_DEV_LOGIN } from '@/lib/auth/auth-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { STORAGE_KEYS, writeStorage } from '@/lib/storage';
import { DEMO_ACCOUNTS, TOUR_BRANCH_CODE, TOUR_SCENARIOS, type TourStep } from '@/lib/tour';

/** 試用導覽：依情境列出步驟，每一步一鍵以對應的示範帳號登入並前往該頁。 */
export function TourView() {
  const { state, login } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const users = useQuery({
    queryKey: ['dev', 'demo-users'],
    queryFn: async () => unwrap(await api.GET('/dev/demo-users')),
    enabled: SHOW_DEV_LOGIN,
    retry: false,
  });

  async function go(step: TourStep, key: string) {
    setError(null);
    const account = DEMO_ACCOUNTS[step.as];
    const user = users.data?.find((u) => u.email === account.email);
    if (!user) {
      setError(`找不到示範帳號 ${account.email}，請確認已建立示範資料。`);
      return;
    }
    setBusy(key);
    try {
      if (state.status !== 'authenticated' || state.user.id !== user.id) {
        // 換帳號時清掉上一個帳號選的分校與團隊，讓系統選新帳號的預設值
        writeStorage(STORAGE_KEYS.branchId, null);
        writeStorage(STORAGE_KEYS.teamId, null);
        await login({ kind: 'dev', userId: user.id });
        // 示範資料以台北總校為主；沒有分校權限（團隊負責人、廠商）時會回空清單
        const { data: branches } = await api.GET('/me/branches');
        const preferred = branches?.find((b) => b.code === TOUR_BRANCH_CODE);
        if (preferred) writeStorage(STORAGE_KEYS.branchId, preferred.id);
      }
      router.push(step.path);
    } catch (err) {
      setError(err);
      setBusy(null);
    }
  }

  if (!SHOW_DEV_LOGIN) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <ErrorAlert title="導覽只在試用模式提供" error="正式環境請用帳號密碼登入。" />
      </main>
    );
  }

  const currentName = state.status === 'authenticated' ? state.user.name : null;

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">補習班 ERP 試用導覽</h1>
        <p className="text-sm text-muted-foreground">
          依情境一步一步試。每一步的按鈕會自動切換成對應的示範帳號並打開該頁面；做完一步回到這頁（
          <code>/tour</code>）再按下一步。這裡只有示範資料，可以放心操作。
        </p>
        <p className="text-sm">
          {currentName ? <>目前登入：{currentName} · </> : null}
          <Link href="/login" className="underline">
            改用登入頁選帳號
          </Link>
        </p>
      </header>

      {users.isError && <ErrorAlert error={users.error} title="無法取得示範帳號" />}
      {error !== null && <ErrorAlert error={error} />}

      {TOUR_SCENARIOS.map((scenario, si) => (
        <Card key={scenario.id}>
          <CardHeader>
            <CardTitle>
              {si + 1}. {scenario.title}
            </CardTitle>
            <CardDescription>{scenario.summary}</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {scenario.steps.map((step, i) => {
                const key = `${scenario.id}-${i}`;
                return (
                  <li
                    key={key}
                    className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                          步驟 {i + 1}：{step.title}
                        </span>
                        <Badge variant="secondary">{DEMO_ACCOUNTS[step.as].label}</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{step.detail}</p>
                    </div>
                    <Button
                      size="sm"
                      className="shrink-0"
                      disabled={!users.data || busy !== null}
                      onClick={() => void go(step, key)}
                    >
                      {busy === key ? '前往中…' : '前往'}
                    </Button>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      ))}
    </main>
  );
}
