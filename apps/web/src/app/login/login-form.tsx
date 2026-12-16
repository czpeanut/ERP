'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorAlert } from '@/components/common/error-alert';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AUTH_MODE, useAuth } from '@/lib/auth/auth-provider';

/** 只接受站內路徑，避免 ?next= 被拿來導向外部網站。 */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

export function LoginForm() {
  const { state, login } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [userId, setUserId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (state.status === 'authenticated') router.replace(next);
  }, [state.status, next, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login({ userId });
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {AUTH_MODE === 'dev' && (
        <Alert>
          <AlertDescription>
            開發模式：以使用者 ID 模擬登入（後端需
            DEV_AUTH=true）。正式的帳號密碼登入完成後會取代此畫面。
          </AlertDescription>
        </Alert>
      )}
      <div className="space-y-2">
        <Label htmlFor="userId">使用者 ID</Label>
        <Input
          id="userId"
          name="userId"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="例如 01a27f48-421c-…"
          autoComplete="username"
          required
          className="font-mono"
        />
      </div>
      {error !== null && <ErrorAlert error={error} />}
      <Button type="submit" className="w-full" disabled={submitting || state.status === 'loading'}>
        {submitting ? '登入中…' : '登入'}
      </Button>
    </form>
  );
}
