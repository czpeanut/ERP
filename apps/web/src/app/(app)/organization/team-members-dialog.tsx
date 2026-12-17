'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { ErrorAlert } from '@/components/common/error-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { orgKeys } from '@/lib/organization';
import { useApiMutation } from '@/lib/use-api-mutation';

/**
 * 團隊成員：老師原則上只屬於一個主要團隊，例外可兼任。
 * 設為主要團隊時，老師原本的主要團隊會自動改為兼任。
 */
export function TeamMembersDialog({ teamId, onClose }: { teamId: string; onClose: () => void }) {
  const [adding, setAdding] = useState('');
  const team = useQuery({
    queryKey: [...orgKeys.teams, teamId],
    queryFn: async () => unwrap(await api.GET('/teams/{id}', { params: { path: { id: teamId } } })),
  });
  const teachers = useQuery({
    queryKey: ['me', 'org', 'teacher-options'],
    queryFn: async () =>
      unwrap(await api.GET('/teachers', { params: { query: { pageSize: 100 } } })).items,
  });

  const set = useApiMutation({
    mutationFn: async ({ teacherId, isPrimary }: { teacherId: string; isPrimary: boolean }) =>
      unwrap(
        await api.PUT('/teams/{id}/members/{teacherId}', {
          params: { path: { id: teamId, teacherId } },
          body: { isPrimary },
        }),
      ),
    invalidate: [orgKeys.teams, ['me', 'org', 'teacher-options'], ['teachers']],
    successMessage: '已更新成員',
    onSuccess: () => setAdding(''),
  });
  const remove = useApiMutation({
    mutationFn: async (teacherId: string) =>
      unwrap(
        await api.DELETE('/teams/{id}/members/{teacherId}', {
          params: { path: { id: teamId, teacherId } },
        }),
      ),
    invalidate: [orgKeys.teams, ['me', 'org', 'teacher-options'], ['teachers']],
    successMessage: '已移除成員',
  });

  const memberIds = new Set(team.data?.members.map((m) => m.teacherId));
  const candidates = (teachers.data ?? []).filter((t) => !memberIds.has(t.id));
  const busy = set.isPending || remove.isPending;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{team.data ? `${team.data.name}：成員` : '團隊成員'}</DialogTitle>
          <DialogDescription>
            老師原則上只屬於一個主要團隊；兼任的團隊標示「兼任」。
          </DialogDescription>
        </DialogHeader>
        {team.isError && <ErrorAlert error={team.error} />}
        <div className="flex items-end gap-2">
          <Select value={adding} onValueChange={setAdding}>
            <SelectTrigger className="w-72" aria-label="選擇要加入的老師">
              <SelectValue placeholder="選擇要加入的老師" />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                  {t.teams.find((m) => m.isPrimary)
                    ? `（主要團隊：${t.teams.find((m) => m.isPrimary)?.name}）`
                    : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            disabled={!adding || busy}
            onClick={() => set.mutate({ teacherId: adding, isPrimary: true })}
          >
            加入為主要團隊
          </Button>
          <Button
            variant="outline"
            disabled={!adding || busy}
            onClick={() => set.mutate({ teacherId: adding, isPrimary: false })}
          >
            加入為兼任
          </Button>
        </div>
        <DataTable
          aria-label="團隊成員"
          rows={team.data?.members}
          rowKey={(m) => m.teacherId}
          loading={team.isPending}
          empty="尚無成員"
          columns={[
            {
              header: '姓名',
              cell: (m) => (m.stageName ? `${m.name}（${m.stageName}）` : m.name),
            },
            { header: '學科', cell: (m) => m.subject ?? '—' },
            {
              header: '身分',
              cell: (m) =>
                m.isPrimary ? <Badge>主要團隊</Badge> : <Badge variant="secondary">兼任</Badge>,
            },
            {
              header: <span className="sr-only">操作</span>,
              align: 'right',
              cell: (m) => (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => set.mutate({ teacherId: m.teacherId, isPrimary: !m.isPrimary })}
                  >
                    {m.isPrimary ? '改為兼任' : '設為主要團隊'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => remove.mutate(m.teacherId)}
                  >
                    移除
                  </Button>
                </>
              ),
            },
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}
