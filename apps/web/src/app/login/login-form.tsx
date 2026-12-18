'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { ErrorAlert } from '@/components/common/error-alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { SHOW_DEV_LOGIN } from '@/lib/auth/auth-client';
import { useAuth, type LoginInput } from '@/lib/auth/auth-provider';

/** 只接受站內路徑，避免 ?next= 被拿來導向外部網站。 */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

export function LoginForm() {
  const { state, login } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (state.status === 'authenticated') router.replace(next);
  }, [state.status, next, router]);

  async function submit(input: LoginInput) {
    setSubmitting(true);
    setError(null);
    try {
      await login(input);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  const disabled = submitting || state.status === 'loading';

  return (
    <div className="space-y-4">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          void submit({
            kind: 'password',
            email: String(form.get('email') ?? ''),
            password: String(form.get('password') ?? ''),
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="email">電子郵件</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">密碼</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        {error !== null && <ErrorAlert error={error} />}
        <Button type="submit" className="w-full" disabled={disabled}>
          {submitting ? '登入中…' : '登入'}
        </Button>
      </form>

      {SHOW_DEV_LOGIN && (
        <DemoUsers disabled={disabled} onPick={(userId) => void submit({ kind: 'dev', userId })} />
      )}

      {SHOW_DEV_LOGIN && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            開發模式：以使用者 ID 登入
          </summary>
          <form
            className="mt-3 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void submit({ kind: 'dev', userId: String(form.get('userId') ?? '') });
            }}
          >
            <Separator />
            <p className="text-xs text-muted-foreground">
              送出 x-dev-user-id 標頭，後端需 DEV_AUTH=true 且非 production。
            </p>
            <Label htmlFor="userId">使用者 ID</Label>
            <Input id="userId" name="userId" required className="font-mono" />
            <Button type="submit" variant="outline" className="w-full" disabled={disabled}>
              以使用者 ID 登入
            </Button>
          </form>
        </details>
      )}
    </div>
  );
}

const ROLE_LABELS: Record<string, string> = {
  HQ_ADMIN: '總部',
  REGION_MANAGER: '區域主任',
  BRANCH_MANAGER: '分校主任',
  STAFF: '行政',
  TEACHER: '老師',
  TEAM_LEADER: '團隊負責人',
  VENDOR: '廠商',
};

function roleLabel(raw: string): string {
  const [role = raw, scope] = raw.split('@');
  const label = ROLE_LABELS[role] ?? role;
  return scope ? `${label}（${scope}）` : label;
}

/** 試用環境：列出示範帳號，一鍵以該身分登入（後端 DEV_AUTH=true 才有資料）。 */
function DemoUsers({ disabled, onPick }: { disabled: boolean; onPick: (userId: string) => void }) {
  const users = useQuery({
    queryKey: ['dev', 'demo-users'],
    queryFn: async () => unwrap(await api.GET('/dev/demo-users')),
    retry: false,
  });
  if (!users.data?.length) return null;
  return (
    <div className="space-y-2">
      <Separator />
      <p className="text-sm font-medium">試用：選一個示範帳號直接登入</p>
      <div className="grid max-h-96 gap-2 overflow-y-auto pr-1">
        {users.data.map((u) => (
          <Button
            key={u.id}
            type="button"
            variant="outline"
            className="h-auto justify-start py-2 text-left"
            disabled={disabled}
            onClick={() => onPick(u.id)}
          >
            <span className="flex flex-col items-start">
              <span>{u.name}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {u.roles.length ? u.roles.map(roleLabel).join('、') : '無角色'}
              </span>
            </span>
          </Button>
        ))}
      </div>
    </div>
  );
}
