import { Suspense } from 'react';
import { ApiStatus } from '@/components/common/api-status';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';

export const metadata = { title: '登入｜補習班 ERP' };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-center text-2xl font-bold">補習班 ERP</h1>
        <Card>
          <CardHeader>
            <CardTitle>登入</CardTitle>
            <CardDescription>學費帳務與老師時段管理</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense>
              <LoginForm />
            </Suspense>
          </CardContent>
        </Card>
        <div className="text-center">
          <ApiStatus />
        </div>
      </div>
    </main>
  );
}
