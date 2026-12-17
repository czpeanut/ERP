'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { orgKeys, SCHOOL_LEVEL_LABELS, useRegions, type SchoolLevel } from '@/lib/organization';
import { useApiMutation } from '@/lib/use-api-mutation';

type Team = components['schemas']['TeamDto'];

const NONE = 'NONE';

/** 新增或編輯團隊。設定負責人時，後端自動加上「團隊負責人」角色。 */
export function TeamDialog({ team, onClose }: { team: Team | null; onClose: () => void }) {
  const regions = useRegions();
  const [regionId, setRegionId] = useState(team?.regionId ?? '');
  const [schoolLevel, setSchoolLevel] = useState<SchoolLevel>(team?.schoolLevel ?? 'JUNIOR');
  const [subject, setSubject] = useState(team?.subject ?? '');
  const [name, setName] = useState(team?.name ?? '');
  const [email, setEmail] = useState(team?.email ?? '');
  const [leaderId, setLeaderId] = useState(team?.leader?.id ?? NONE);
  const [active, setActive] = useState(team?.active ?? true);
  const [showErrors, setShowErrors] = useState(false);

  const users = useQuery({
    queryKey: ['me', 'org', 'leader-options'],
    queryFn: async () =>
      unwrap(await api.GET('/users', { params: { query: { pageSize: 100 } } })).items,
  });

  const errors = {
    regionId: regionId ? null : '請選擇區域',
    subject: subject.trim() ? null : '請輸入學科',
    email: !email.trim() || /^[^\s@]+@[^\s@]+$/.test(email.trim()) ? null : 'Email 格式不正確',
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : null);

  const save = useApiMutation({
    mutationFn: async () => {
      const body = {
        regionId,
        schoolLevel,
        subject: subject.trim(),
        name: name.trim() || undefined,
        email: email.trim() || null,
        leaderId: leaderId === NONE ? null : leaderId,
      };
      return team
        ? unwrap(
            await api.PATCH('/teams/{id}', {
              params: { path: { id: team.id } },
              body: { ...body, active },
            }),
          )
        : unwrap(await api.POST('/teams', { body }));
    },
    invalidate: [orgKeys.teams],
    successMessage: team ? '已更新團隊' : '已新增團隊',
    toastOnError: false,
    onSuccess: onClose,
  });

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={team ? `編輯團隊：${team.name}` : '新增團隊'}
      submitting={save.isPending}
      error={save.error}
      onSubmit={() => {
        setShowErrors(true);
        if (!hasErrors) save.mutate();
      }}
    >
      <div className="grid grid-cols-3 gap-4">
        <Field label="區域" htmlFor="team-region" required error={err('regionId')}>
          <Select value={regionId} onValueChange={setRegionId}>
            <SelectTrigger id="team-region" className="w-full">
              <SelectValue placeholder="選擇區域" />
            </SelectTrigger>
            <SelectContent>
              {(regions.data ?? []).map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="學制" htmlFor="team-level" required>
          <Select value={schoolLevel} onValueChange={(v) => setSchoolLevel(v as SchoolLevel)}>
            <SelectTrigger id="team-level" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SCHOOL_LEVEL_LABELS) as SchoolLevel[]).map((l) => (
                <SelectItem key={l} value={l}>
                  {SCHOOL_LEVEL_LABELS[l]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="學科" htmlFor="team-subject" required error={err('subject')}>
          <Input id="team-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
      </div>
      <Field label="名稱" htmlFor="team-name" hint="留空時用「區域＋學制＋學科」，例如中部國中數學">
        <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="負責人" htmlFor="team-leader" hint="設定後自動取得「團隊負責人」角色">
          <Select value={leaderId} onValueChange={setLeaderId}>
            <SelectTrigger id="team-leader" className="w-full">
              <SelectValue placeholder={users.isPending ? '載入中…' : '未設定'} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>未設定</SelectItem>
              {(users.data ?? [])
                .filter((u) => u.active || u.id === team?.leader?.id)
                .map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}（{u.email}）
                  </SelectItem>
                ))}
              {team?.leader && users.data && !users.data.some((u) => u.id === team.leader?.id) && (
                <SelectItem value={team.leader.id}>{team.leader.name}</SelectItem>
              )}
            </SelectContent>
          </Select>
        </Field>
        <Field label="聯絡信箱" htmlFor="team-email" error={err('email')}>
          <Input
            id="team-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
      </div>
      {team && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="team-active"
            checked={active}
            onCheckedChange={(v) => setActive(v === true)}
          />
          <Label htmlFor="team-active">啟用</Label>
        </div>
      )}
    </FormDialog>
  );
}
