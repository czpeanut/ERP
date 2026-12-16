import { api } from '@/api/client';

export const dynamic = 'force-dynamic';

async function apiStatus(): Promise<string> {
  try {
    const { data, error } = await api.GET('/health');
    if (error || !data) return '無法連線';
    return data.database === 'ok' ? '正常' : '資料庫異常';
  } catch {
    return '無法連線';
  }
}

export default async function Home() {
  const status = await apiStatus();
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-bold">補習班 ERP</h1>
      <p className="mt-2 text-slate-600">Phase 0：專案骨架。功能頁面於 Phase 1 起由 A4 實作。</p>
      <dl className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
        <dt className="text-sm text-slate-500">API 狀態</dt>
        <dd className="text-lg font-medium" data-testid="api-status">
          {status}
        </dd>
      </dl>
    </main>
  );
}
