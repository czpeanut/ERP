import { api } from '@/api/client';

/** 伺服器端元件：檢查 API 與資料庫是否正常（使用 API_INTERNAL_URL）。 */
async function apiStatus(): Promise<string> {
  try {
    const { data, error } = await api.GET('/health');
    if (error || !data) return '無法連線';
    return data.database === 'ok' ? '正常' : '資料庫異常';
  } catch {
    return '無法連線';
  }
}

export async function ApiStatus() {
  const status = await apiStatus();
  return (
    <p className="text-xs text-muted-foreground">
      系統狀態：
      <span
        data-testid="api-status"
        className={status === '正常' ? 'text-emerald-700' : 'text-destructive'}
      >
        {status}
      </span>
    </p>
  );
}
