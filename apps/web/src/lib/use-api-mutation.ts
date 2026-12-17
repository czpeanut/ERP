'use client';

import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { toApiError, type ApiError } from '@/api/errors';
import { showErrorToast } from '@/components/common/error-toast';

interface Options<TInput, TResult> {
  mutationFn: (input: TInput) => Promise<TResult>;
  /** 成功後重新取得的查詢（前綴比對） */
  invalidate?: QueryKey[];
  /** 成功提示；省略則不提示 */
  successMessage?: string | ((result: TResult) => string);
  onSuccess?: (result: TResult, input: TInput) => void;
  /**
   * 失敗時是否顯示提示（預設 true）。表單在對話框內顯示錯誤時設為 false，
   * 改用回傳的 `error` 顯示 <ErrorAlert>。
   */
  toastOnError?: boolean;
}

/** 寫入用的 mutation：統一處理錯誤轉換、成功提示與快取更新。 */
export function useApiMutation<TInput = void, TResult = unknown>(opts: Options<TInput, TResult>) {
  const queryClient = useQueryClient();
  return useMutation<TResult, ApiError, TInput>({
    mutationFn: async (input) => {
      try {
        return await opts.mutationFn(input);
      } catch (e) {
        throw toApiError(e);
      }
    },
    onSuccess: async (result, input) => {
      await Promise.all(
        (opts.invalidate ?? []).map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      if (opts.successMessage) {
        toast.success(
          typeof opts.successMessage === 'function'
            ? opts.successMessage(result)
            : opts.successMessage,
        );
      }
      opts.onSuccess?.(result, input);
    },
    onError: (error) => {
      if (opts.toastOnError ?? true) showErrorToast(error);
    },
  });
}
