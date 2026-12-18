'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { toApiError } from '@/api/errors';
import { showErrorToast } from '@/components/common/error-toast';
import { Button } from '@/components/ui/button';

type FileResult = { data?: Blob; error?: unknown; response: Response };

/** 下載需要登入的檔案（例如 Excel）。fetchFile 要用 `parseAs: 'blob'` 呼叫 api client。 */
export function DownloadButton({
  label,
  filename,
  fetchFile,
}: {
  label: string;
  filename: string;
  fetchFile: () => Promise<FileResult>;
}) {
  const [loading, setLoading] = useState(false);

  async function download() {
    setLoading(true);
    try {
      const { data, error, response } = await fetchFile();
      if (error !== undefined || !response.ok || !data) throw toApiError(error, response.status);
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      showErrorToast(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={download} disabled={loading}>
      <Download className="size-4" />
      {loading ? '下載中…' : label}
    </Button>
  );
}
