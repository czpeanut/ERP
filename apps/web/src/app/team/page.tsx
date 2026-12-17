'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page-header';
import { ActiveBadge } from '@/components/common/status-badge';
import { Badge } from '@/components/ui/badge';
import { SCHOOL_LEVEL_LABELS } from '@/lib/organization';
import { useTeam } from '@/lib/team/team-provider';

/** 我的團隊：成員名單。之後的校稿、教務分派、月報都放在團隊頁。 */
export default function MyTeamPage() {
  const { current, teamHeader } = useTeam();
  const team = useQuery({
    queryKey: ['team', current.id],
    queryFn: async () =>
      unwrap(await api.GET('/teams/current', { params: { header: teamHeader } })),
  });

  return (
    <>
      <PageHeader
        title={current.name}
        description={`${current.regionName}・${SCHOOL_LEVEL_LABELS[current.schoolLevel]}・${current.subject}`}
      />
      <DataTable
        aria-label="團隊成員"
        rows={team.data?.members}
        rowKey={(m) => m.teacherId}
        loading={team.isPending}
        error={team.error}
        empty="團隊還沒有成員，請聯絡總部管理者加入"
        columns={[
          { header: '姓名', cell: (m) => m.name },
          { header: '藝名', cell: (m) => m.stageName ?? '—' },
          { header: '學科', cell: (m) => m.subject ?? '—' },
          {
            header: '身分',
            cell: (m) =>
              m.isPrimary ? <Badge>主要團隊</Badge> : <Badge variant="secondary">兼任</Badge>,
          },
          { header: '狀態', cell: (m) => <ActiveBadge active={m.active} /> },
        ]}
      />
    </>
  );
}
