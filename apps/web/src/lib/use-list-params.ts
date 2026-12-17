'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/**
 * 列表的篩選與分頁存在網址（?q=…&page=2），重新整理或分享連結時條件不會遺失。
 * 改變篩選條件時頁碼回到第 1 頁。
 */
export function useListParams<K extends string>(keys: readonly K[]) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const page = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const values = Object.fromEntries(keys.map((k) => [k, searchParams.get(k) ?? ''])) as Record<
    K,
    string
  >;

  const update = useCallback(
    (changes: Partial<Record<K | 'page', string | number | null>>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === undefined || value === '') next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in changes)) next.delete('page');
      if (next.get('page') === '1') next.delete('page');
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [searchParams, router, pathname],
  );

  return { page, values, update };
}
