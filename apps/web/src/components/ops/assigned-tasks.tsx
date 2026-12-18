'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { Field } from '@/components/common/field';
import { FormDialog } from '@/components/common/form-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { addDays, todayTaipei } from '@/lib/dates';
import { formatDateTime } from '@/lib/format';
import { opsKeys, taipeiIso } from '@/lib/ops';
import { useApiMutation } from '@/lib/use-api-mutation';

/** 我指派的任務與進度。detailBase 是任務詳細頁的路徑前綴（分校系統 /tasks、團隊頁 /team/tasks）。 */
export function AssignedTasks({ detailBase }: { detailBase: string }) {
  const tasks = useQuery({
    queryKey: opsKeys.assigned,
    queryFn: async () => unwrap(await api.GET('/tasks')),
  });
  return (
    <DataTable
      aria-label="我指派的任務"
      rows={tasks.data}
      rowKey={(t) => t.id}
      loading={tasks.isPending}
      error={tasks.error}
      empty="還沒有指派任務"
      columns={[
        { header: '截止時間', cell: (t) => formatDateTime(t.dueAt) },
        {
          header: '任務',
          cell: (t) => (
            <Link href={`${detailBase}/${t.id}`} className="font-medium hover:underline">
              {t.title}
            </Link>
          ),
        },
        {
          header: '進度',
          cell: (t) =>
            t.cancelledAt ? (
              <Badge variant="outline">已取消</Badge>
            ) : (
              <span className={t.submitted === t.total ? 'text-emerald-700' : undefined}>
                {t.submitted} / {t.total} 已繳交
              </span>
            ),
        },
        { header: '建立時間', cell: (t) => formatDateTime(t.createdAt) },
      ]}
    />
  );
}

/** 指派任務：選負責對象、填截止時間（填多個為定期繳交）。 */
export function TaskCreateDialog({ onClose }: { onClose: () => void }) {
  const targets = useQuery({
    queryKey: opsKeys.targets,
    queryFn: async () => unwrap(await api.GET('/tasks/targets')),
  });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [link, setLink] = useState('');
  const [dues, setDues] = useState([{ date: addDays(todayTaipei(), 14), time: '23:59' }]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const toggle = (key: string) => {
    const next = new Set(picked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPicked(next);
  };
  const ofKind = (kind: string) =>
    [...picked].filter((k) => k.startsWith(`${kind}:`)).map((k) => k.slice(kind.length + 1));

  const create = useApiMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/tasks', {
          body: {
            title: title.trim(),
            description: description.trim() || null,
            link: link.trim() || null,
            dueAts: dues.filter((d) => d.date).map((d) => taipeiIso(d.date, d.time || '23:59')),
            branchIds: ofKind('branch'),
            teamIds: ofKind('team'),
            userIds: ofKind('user'),
          },
        }),
      ),
    invalidate: [opsKeys.assigned],
    successMessage: (rows) => (rows.length > 1 ? `已建立 ${rows.length} 筆定期任務` : '已指派任務'),
    toastOnError: false,
    onSuccess: onClose,
  });

  const groups = [
    { kind: 'branch', label: '分校', items: targets.data?.branches.map((b) => [b.id, b.name]) },
    { kind: 'team', label: '團隊', items: targets.data?.teams.map((t) => [t.id, t.name]) },
    {
      kind: 'user',
      label: '講師',
      items: targets.data?.teachers.map((t) => [t.userId, `${t.name}（${t.teamName}）`]),
    },
  ].filter((g) => g.items?.length);

  return (
    <FormDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="指派任務"
      description="截止前兩週會通知負責人；截止後還沒繳交會通知你。"
      submitLabel="指派"
      submitting={create.isPending}
      error={create.error}
      onSubmit={() => create.mutate()}
    >
      <Field label="任務名稱" htmlFor="task-title" required>
        <Input id="task-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="說明" htmlFor="task-desc">
        <Textarea
          id="task-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <Field label="上傳連結" htmlFor="task-upload" hint="例如 Google 雲端硬碟的上傳資料夾">
        <Input id="task-upload" type="url" value={link} onChange={(e) => setLink(e.target.value)} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">
          截止時間<span className="text-destructive">*</span>
        </legend>
        {dues.map((d, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              type="date"
              aria-label={`截止日期 ${i + 1}`}
              required
              value={d.date}
              onChange={(e) =>
                setDues(dues.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))
              }
            />
            <Input
              type="time"
              aria-label={`截止時刻 ${i + 1}`}
              className="w-32"
              value={d.time}
              onChange={(e) =>
                setDues(dues.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))
              }
            />
            {dues.length > 1 && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="移除這個截止時間"
                onClick={() => setDues(dues.filter((_, j) => j !== i))}
              >
                <X className="size-4" />
              </Button>
            )}
          </div>
        ))}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={dues.length >= 12}
          onClick={() => setDues([...dues, { date: '', time: '23:59' }])}
        >
          <Plus className="size-4" />
          再加一個截止時間（定期繳交）
        </Button>
      </fieldset>
      {targets.isPending ? (
        <p className="text-sm text-muted-foreground">載入負責對象…</p>
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">你沒有可以指派任務的對象。</p>
      ) : (
        groups.map((g) => (
          <fieldset key={g.kind} className="space-y-2">
            <legend className="text-sm font-medium">{g.label}</legend>
            <div className="grid grid-cols-2 gap-2">
              {g.items!.map(([id, name]) => {
                const key = `${g.kind}:${id}`;
                return (
                  <div key={key} className="flex items-center gap-2">
                    <Checkbox
                      id={key}
                      checked={picked.has(key)}
                      onCheckedChange={() => toggle(key)}
                    />
                    <Label htmlFor={key} className="font-normal">
                      {name}
                    </Label>
                  </div>
                );
              })}
            </div>
          </fieldset>
        ))
      )}
    </FormDialog>
  );
}
