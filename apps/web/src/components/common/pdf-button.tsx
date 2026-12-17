'use client';

import { FileText } from 'lucide-react';
import { useState } from 'react';
import { toApiError } from '@/api/errors';
import { showErrorToast } from '@/components/common/error-toast';
import { Button } from '@/components/ui/button';

type PdfResult = { data?: Blob; error?: unknown; response: Response };

/**
 * 開啟需要登入（與分校、團隊標頭）的 PDF：透過 api client 取得檔案後開新分頁，
 * 不能直接用 <a href>。fetchPdf 要用 `parseAs: 'blob'` 呼叫 api client。
 */
export function PdfButton({
  label,
  fetchPdf,
  variant = 'outline',
  size = 'sm',
}: {
  label: string;
  fetchPdf: () => Promise<PdfResult>;
  variant?: 'outline' | 'ghost' | 'default';
  size?: 'sm' | 'default';
}) {
  const [loading, setLoading] = useState(false);

  async function open() {
    // 先開分頁再填入內容，避免被瀏覽器當成彈出式視窗擋下
    const tab = window.open('', '_blank');
    setLoading(true);
    try {
      const { data, error, response } = await fetchPdf();
      if (error !== undefined || !response.ok || !data) throw toApiError(error, response.status);
      const url = URL.createObjectURL(data);
      if (tab) tab.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      showErrorToast(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button type="button" variant={variant} size={size} onClick={open} disabled={loading}>
      <FileText className="size-4" />
      {loading ? '開啟中…' : label}
    </Button>
  );
}
