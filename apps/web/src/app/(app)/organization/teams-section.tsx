'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { ActiveBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { orgKeys, SCHOOL_LEVEL_LABELS } from '@/lib/organization';
import { TeamDialog } from './team-dialog';
import { TeamMembersDialog } from './team-members-dialog';

type TeamSummary = components['schemas']['TeamSummaryDto'];

/** 老師團隊：區域 × 學制 × 學科。 */
export function TeamsSection() {
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [members, setMembers] = useState<string | null>(null);

  const teams = useQuery({
    queryKey: [...orgKeys.teams, { includeInactive }],
    queryFn: async () =>
      unwrap(
        await api.GET('/teams', {
          params: { query: { active: includeInactive ? false : undefined } },
        }),
      ),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>老師團隊</CardTitle>
        <CardAction className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Checkbox
              id="teams-inactive"
              checked={includeInactive}
              onCheckedChange={(v) => setIncludeInactive(v === true)}
            />
            <Label htmlFor="teams-inactive">包含已停用</Label>
          </div>
          <Button size="sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" />
            新增團隊
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <DataTable<TeamSummary>
          aria-label="團隊列表"
          rows={teams.data}
          rowKey={(t) => t.id}
          loading={teams.isPending}
          error={teams.error}
          empty="尚未建立團隊"
          columns={[
            { header: '名稱', cell: (t) => t.name },
            { header: '區域', cell: (t) => t.regionName },
            { header: '學制', cell: (t) => SCHOOL_LEVEL_LABELS[t.schoolLevel] },
            { header: '學科', cell: (t) => t.subject },
            { header: '負責人', cell: (t) => t.leader?.name ?? '—' },
            { header: '成員', align: 'right', cell: (t) => t.memberCount },
            { header: '狀態', cell: (t) => <ActiveBadge active={t.active} /> },
            {
              header: <span className="sr-only">操作</span>,
              align: 'right',
              cell: (t) => (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setMembers(t.id)}>
                    成員
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(t.id)}>
                    編輯
                  </Button>
                </>
              ),
            },
          ]}
        />
      </CardContent>
      {editing === 'new' && <TeamDialog team={null} onClose={() => setEditing(null)} />}
      {editing && editing !== 'new' && <EditTeam id={editing} onClose={() => setEditing(null)} />}
      {members && <TeamMembersDialog teamId={members} onClose={() => setMembers(null)} />}
    </Card>
  );
}

function EditTeam({ id, onClose }: { id: string; onClose: () => void }) {
  const team = useQuery({
    queryKey: [...orgKeys.teams, id],
    queryFn: async () => unwrap(await api.GET('/teams/{id}', { params: { path: { id } } })),
  });
  if (team.isError) return <ErrorAlert error={team.error} className="mt-3" />;
  if (!team.data) return null;
  return <TeamDialog team={team.data} onClose={onClose} />;
}
