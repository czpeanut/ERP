'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageLoading } from '@/components/common/page-loading';
import { readStorage, STORAGE_KEYS, writeStorage } from '@/lib/storage';

export type TeamSummary = components['schemas']['TeamSummaryDto'];

interface TeamContextValue {
  teams: TeamSummary[];
  current: TeamSummary;
  switchTeam(teamId: string): void;
  /** 團隊層級 API 要帶的標頭：`params: { header: teamHeader }` */
  teamHeader: { 'x-team-id': string };
}

const TeamContext = createContext<TeamContextValue | null>(null);

/**
 * 團隊切換（團隊負責人）：清單來自 `GET /me/teams`，選定的團隊存在 localStorage（`erp.teamId`）。
 * 團隊層級的 API 以 x-team-id 標頭指定團隊，由頁面以 `teamHeader` 明確帶入。
 */
export function TeamProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    readStorage(STORAGE_KEYS.teamId),
  );
  const teamsQuery = useQuery({
    queryKey: ['me', 'teams'],
    queryFn: async () => unwrap(await api.GET('/me/teams')),
  });
  const teams = teamsQuery.data;
  const current = teams?.find((t) => t.id === selectedId) ?? teams?.[0] ?? null;

  const switchTeam = useCallback(
    (teamId: string) => {
      writeStorage(STORAGE_KEYS.teamId, teamId);
      queryClient.removeQueries({ queryKey: ['team'] });
      setSelectedId(teamId);
    },
    [queryClient],
  );

  const value = useMemo(
    () =>
      current && teams
        ? { teams, current, switchTeam, teamHeader: { 'x-team-id': current.id } }
        : null,
    [current, teams, switchTeam],
  );

  if (teamsQuery.isPending) return <PageLoading />;
  if (teamsQuery.isError) {
    return (
      <div className="p-6">
        <ErrorAlert error={teamsQuery.error} title="無法取得團隊清單" />
      </div>
    );
  }
  if (!value) {
    return (
      <div className="p-6">
        <ErrorAlert title="尚未負責任何團隊" error="請聯絡總部管理者設定你負責的團隊。" />
      </div>
    );
  }
  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam(): TeamContextValue {
  const ctx = useContext(TeamContext);
  if (!ctx) throw new Error('useTeam 必須在 TeamProvider 內使用');
  return ctx;
}
