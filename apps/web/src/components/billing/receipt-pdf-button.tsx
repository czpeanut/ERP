'use client';

import { Printer } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { toApiError } from '@/api/errors';
import { showErrorToast } from '@/components/common/error-toast';
import { Button } from '@/components/ui/button';

/**
 * 開啟收據 PDF。PDF 需要登入與分校標頭，不能直接用 <a href>，
 * 所以透過 api client 取得檔案後開新分頁（瀏覽器內建的 PDF 檢視器可列印）。
 */
export function ReceiptPdfButton({
  receiptId,
  label = '列印收據',
  variant = 'outline',
  size = 'sm',
}: {
  receiptId: string;
  label?: string;
  variant?: 'outline' | 'ghost' | 'default';
  size?: 'sm' | 'default';
}) {
  const [loading, setLoading] = useState(false);

  async function open() {
    // 先開分頁再填入內容，避免被瀏覽器當成彈出式視窗擋下
    const tab = window.open('', '_blank');
    setLoading(true);
    try {
      const { data, error, response } = await api.GET('/receipts/{id}/pdf', {
        params: { path: { id: receiptId } },
        parseAs: 'blob',
      });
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
      <Printer className="size-4" />
      {loading ? '開啟中…' : label}
    </Button>
  );
}
