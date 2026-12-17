'use client';

import { toast } from 'sonner';
import { toApiError } from '@/api/errors';
import { detailItems } from './error-details';
import { ErrorDetailList } from './error-alert';

/** 操作失敗（送出表單、按鈕動作）時的提示。衝突類錯誤會列出衝突內容。 */
export function showErrorToast(error: unknown) {
  const err = toApiError(error);
  const items = detailItems(err.details);
  toast.error(err.message, {
    description: items.length > 0 ? <ErrorDetailList items={items} /> : undefined,
    duration: err.isConflict ? 10_000 : 5_000,
  });
}
