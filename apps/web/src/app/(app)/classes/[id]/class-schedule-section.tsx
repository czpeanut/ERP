'use client';

import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Plus, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DataTable } from '@/components/common/data-table';
import { useClassroomOptions, useTeacherOptions } from '@/components/common/entity-selects';
import { Button } from '@/components/ui/button';
import { addDays, minDate } from '@/lib/dates';
import { formatDate, formatMinuteOfDay, formatWeekday } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { GenerateSessionsDialog } from './generate-sessions-dialog';
import { ScheduleRuleDialog } from './schedule-rule-dialog';

type Klass = components['schemas']['ClassDto'];
type Schedule = components['schemas']['ClassScheduleDto'];

/**
 * 班級排課：週期規則 → 預覽展開結果與衝突 → 確認寫入。
 * 課堂只能展開一次；之後的異動（改期、取消、換老師）到課表上個別處理。
 */
export function ClassScheduleSection({ klass, canEdit }: { klass: Klass; canEdit: boolean }) {
  const [editing, setEditing] = useState<Schedule | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Schedule | null>(null);
  const [generating, setGenerating] = useState(false);
  const teachers = useTeacherOptions();
  const classrooms = useClassroomOptions();
  const teacherNames = new Map((teachers.data ?? []).map((t) => [t.id, t.name]));
  const classroomNames = new Map((classrooms.data ?? []).map((r) => [r.id, r.name]));

  const schedules = useQuery({
    queryKey: ['class-schedules', klass.id],
    queryFn: async () =>
      unwrap(
        await api.GET('/classes/{classId}/schedules', { params: { path: { classId: klass.id } } }),
      ),
  });

  // 只用來判斷是否已展開（課堂只能展開一次）
  const sessions = useQuery({
    queryKey: ['sessions', { classId: klass.id, scope: 'count' }],
    queryFn: async () =>
      unwrap(
        await api.GET('/sessions', {
          params: {
            query: {
              classId: klass.id,
              from: klass.termStart,
              to: minDate(klass.termEnd, addDays(klass.termStart, 92)),
              includeCancelled: true,
            },
          },
        }),
      ),
  });
  const generated = (sessions.data?.length ?? 0) > 0;
  const editable = canEdit && klass.status !== 'CLOSED';

  const remove = useApiMutation({
    mutationFn: async (s: Schedule) =>
      unwrap(
        await api.DELETE('/classes/{classId}/schedules/{id}', {
          params: { path: { classId: klass.id, id: s.id } },
        }),
      ),
    invalidate: [['class-schedules', klass.id]],
    successMessage: '已刪除排課規則',
  });

  return (
    <section className="mb-8" aria-labelledby="schedule-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="schedule-title" className="text-lg font-semibold">
            排課
          </h2>
          {generated && (
            <p className="text-sm text-muted-foreground" data-testid="sessions-generated">
              課堂已展開，異動請到課表處理。
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href={`/timetable?mode=class&id=${klass.id}&date=${klass.termStart}`}>
              <CalendarDays className="size-4" />
              班級課表
            </Link>
          </Button>
          {editable && !generated && (
            <>
              <Button variant="outline" onClick={() => setEditing('new')}>
                <Plus className="size-4" />
                新增規則
              </Button>
              <Button
                onClick={() => setGenerating(true)}
                disabled={!schedules.data?.length}
                title={schedules.data?.length ? undefined : '請先新增排課規則'}
              >
                <Wand2 className="size-4" />
                預覽並展開課堂
              </Button>
            </>
          )}
        </div>
      </div>
      <DataTable
        aria-label="排課規則"
        rows={schedules.data}
        rowKey={(s) => s.id}
        loading={schedules.isPending}
        error={schedules.error}
        empty="還沒有排課規則"
        columns={[
          { header: '星期', cell: (s) => formatWeekday(s.weekday) },
          {
            header: '時間',
            cell: (s) => `${formatMinuteOfDay(s.startMinute)}–${formatMinuteOfDay(s.endMinute)}`,
          },
          { header: '老師', cell: (s) => teacherNames.get(s.teacherId) ?? '—' },
          {
            header: '教室',
            cell: (s) => (s.classroomId ? (classroomNames.get(s.classroomId) ?? '—') : '不指定'),
          },
          {
            header: '生效期間',
            cell: (s) =>
              `${formatDate(s.effectiveFrom)} – ${s.effectiveTo ? formatDate(s.effectiveTo) : '結業'}`,
          },
          ...(editable && !generated
            ? [
                {
                  header: <span className="sr-only">操作</span>,
                  align: 'right' as const,
                  cell: (s: Schedule) => (
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>
                        編輯
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleting(s)}>
                        刪除
                      </Button>
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
      {editing && (
        <ScheduleRuleDialog
          klass={klass}
          schedule={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {generating && (
        <GenerateSessionsDialog
          klass={klass}
          teacherNames={teacherNames}
          classroomNames={classroomNames}
          onClose={() => setGenerating(false)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={() => setDeleting(null)}
        title="刪除排課規則"
        confirmLabel="刪除"
        destructive
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </section>
  );
}
