'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';

export type Region = components['schemas']['RegionDto'];
export type Area = components['schemas']['AreaDto'];
export type Brand = components['schemas']['BrandDto'];
export type SchoolLevel = components['schemas']['SchoolLevel'];

export const SCHOOL_LEVEL_LABELS: Record<SchoolLevel, string> = { JUNIOR: '國中', SENIOR: '高中' };

/** 組織資料的查詢 key（不屬於分校，切換分校時不必清除）。 */
export const orgKeys = {
  brands: ['me', 'org', 'brands'] as const,
  regions: ['me', 'org', 'regions'] as const,
  teams: ['me', 'org', 'teams'] as const,
};

export function useBrands() {
  return useQuery({
    queryKey: orgKeys.brands,
    queryFn: async () => unwrap(await api.GET('/brands')),
  });
}

/** 區域與其縣市區。 */
export function useRegions() {
  return useQuery({
    queryKey: orgKeys.regions,
    queryFn: async () => unwrap(await api.GET('/regions')),
  });
}

/** 縣市區顯示名稱：「中部／台中」。 */
export function areaLabel(regions: Region[] | undefined, areaId: string): string {
  for (const r of regions ?? []) {
    const a = r.areas.find((x) => x.id === areaId);
    if (a) return `${r.name}／${a.name}`;
  }
  return '（未知縣市區）';
}
