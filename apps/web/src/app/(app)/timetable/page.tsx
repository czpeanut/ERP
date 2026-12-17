'use client';

import type { DatesSetArg, EventClickArg, EventInput } from '@fullcalendar/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Calendar } from '@/components/calendar/calendar';
import {
  OptionSelect,
  useClassOptions,
  useClassroomOptions,
  useTeacherOptions,
} from '@/components/common/entity-selects';
import { ErrorAlert } from '@/components/common/error-alert';
import { PageHeader } from '@/components/common/page-header';
import { PageLoading } from '@/components/common/page-loading';
import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { canAccess } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { isoToCalendar } from '@/lib/calendar-time';
import { addDays } from '@/lib/dates';
import { useListParams } from '@/lib/use-list-params';
import { cn } from '@/lib/utils';
import { SessionDialog } from './session-dialog';

type Entry = components['schemas']['TimetableEntryDto'];
type Mode = 'teacher' | 'classroom' | 'class';

const MODES: { id: Mode; label: string }[] = [
  { id: 'class', label: '班級' },
  { id: 'teacher', label: '老師' },
  { id: 'classroom', label: '教室' },
];

const VIEWS = ['timeGridDay', 'timeGridWeek', 'dayGridMonth'] as const;

const COLORS = {
  scheduled: '#2563eb',
  makeup: '#7c3aed',
  completed: '#64748b',
  cancelled: '#e2e8f0',
  busy: '#cbd5e1',
};

/**
 * 課表：依班級／老師／教室檢視，日／週／月切換。條件存在網址（?mode=&id=&view=&date=）。
 * 老師的課表會包含其他分校的課堂，但只顯示為「忙碌」。
 */
export default function TimetablePage() {
  const user = useCurrentUser();
  const { current } = useBranch();
  const isOffice = canAccess(user, current.id, { roles: ['BRANCH_MANAGER', 'STAFF'] });
  const { values, update } = useListParams(['mode', 'id', 'view', 'date'] as const);

  const me = useQuery({
    queryKey: ['me', 'teacher'],
    queryFn: async () => unwrap(await api.GET('/me/teacher')),
    enabled: !isOffice,
  });
  const teachers = useTeacherOptions(isOffice);
  const classrooms = useClassroomOptions();
  const classes = useClassOptions();

  const mode: Mode = isOffice ? (values.mode as Mode) || 'class' : 'teacher';
  const targetId = isOffice ? values.id : (me.data?.id ?? '');
  const view = (VIEWS as readonly string[]).includes(values.view) ? values.view : 'timeGridWeek';

  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [selected, setSelected] = useState<Entry | null>(null);

  const sessions = useQuery({
    queryKey: ['sessions', { mode, targetId, ...range }],
    queryFn: async () =>
      unwrap(
        await api.GET('/sessions', {
          params: {
            query: {
              from: range!.from,
              to: range!.to,
              includeCancelled: true,
              ...(mode === 'teacher'
                ? { teacherId: targetId }
                : mode === 'classroom'
                  ? { classroomId: targetId }
                  : { classId: targetId }),
            },
          },
        }),
      ),
    enabled: !!range && !!targetId,
    placeholderData: (prev) => prev,
  });

  const classNames = new Map((classes.data ?? []).map((c) => [c.id, c.name]));
  const classroomNames = new Map((classrooms.data ?? []).map((r) => [r.id, r.name]));

  const titleOf = (e: Entry) =>
    e.busy
      ? '其他分校（忙碌）'
      : `${(e.classId && classNames.get(e.classId)) || '課堂'}${e.seq ? ` 第 ${e.seq} 堂` : ''}`;

  const events: EventInput[] = (sessions.data ?? []).map((e, i) => {
    const color = e.busy
      ? COLORS.busy
      : e.status === 'CANCELLED'
        ? COLORS.cancelled
        : e.status === 'COMPLETED'
          ? COLORS.completed
          : e.isMakeup
            ? COLORS.makeup
            : COLORS.scheduled;
    const detail =
      mode === 'class'
        ? e.teacher.name
        : [
            mode === 'teacher' ? null : e.teacher.name,
            e.classroomId && classroomNames.get(e.classroomId),
          ]
            .filter(Boolean)
            .join('・');
    return {
      id: e.id ?? `busy-${i}`,
      start: isoToCalendar(e.startsAt),
      end: isoToCalendar(e.endsAt),
      title: `${e.status === 'CANCELLED' ? '［已取消］' : ''}${titleOf(e)}${detail && !e.busy ? `｜${detail}` : ''}`,
      backgroundColor: color,
      textColor: e.status === 'CANCELLED' || e.busy ? '#475569' : '#fff',
      classNames: cn(e.status === 'CANCELLED' && 'line-through', e.busy && 'cursor-default'),
      extendedProps: { entry: e },
    };
  });

  function handleDatesSet(arg: DatesSetArg) {
    // 日曆以 UTC 表示台北牆上時間，start/end 的 UTC 日期就是台北日期；end 為不含
    const from = arg.start.toISOString().slice(0, 10);
    const to = addDays(arg.end.toISOString().slice(0, 10), -1);
    setRange((prev) => (prev?.from === from && prev.to === to ? prev : { from, to }));
    const date = arg.view.currentStart.toISOString().slice(0, 10);
    if (arg.view.type !== view || (values.date && values.date !== date)) {
      update({ view: arg.view.type === 'timeGridWeek' ? null : arg.view.type, date, page: null });
    }
  }

  function handleClick(arg: EventClickArg) {
    const entry = arg.event.extendedProps.entry as Entry;
    if (!entry.busy && entry.id) setSelected(entry);
  }

  const options =
    mode === 'teacher'
      ? (teachers.data ?? []).map((t) => ({ id: t.id, label: t.name }))
      : mode === 'classroom'
        ? (classrooms.data ?? []).map((r) => ({ id: r.id, label: r.name }))
        : (classes.data ?? []).map((c) => ({ id: c.id, label: `${c.name}（${c.code}）` }));

  return (
    <>
      <PageHeader
        title="課表"
        description={
          isOffice
            ? '點選課堂可改期、換老師或教室、取消。老師課表包含其他分校（只顯示忙碌）。'
            : '你在各分校的課堂；其他分校的課堂只顯示為忙碌。'
        }
      />
      {isOffice && (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-md border bg-background p-0.5"
            role="group"
            aria-label="檢視方式"
          >
            {MODES.map((m) => (
              <Button
                key={m.id}
                size="sm"
                variant={mode === m.id ? 'default' : 'ghost'}
                aria-pressed={mode === m.id}
                onClick={() => update({ mode: m.id, id: null, page: null })}
              >
                {m.label}
              </Button>
            ))}
          </div>
          <OptionSelect
            aria-label={`選擇${MODES.find((m) => m.id === mode)?.label}`}
            className="w-64"
            value={targetId}
            onChange={(id) => update({ id, page: null })}
            placeholder={`選擇${MODES.find((m) => m.id === mode)?.label}`}
            options={options}
          />
        </div>
      )}

      {!isOffice && me.isPending ? (
        <PageLoading />
      ) : !isOffice && me.isError ? (
        <ErrorAlert error={me.error} title="找不到你的老師資料" />
      ) : !targetId ? (
        <p className="rounded-md border bg-background p-6 text-center text-sm text-muted-foreground">
          請選擇要檢視的{MODES.find((m) => m.id === mode)?.label}
        </p>
      ) : (
        <>
          {sessions.isError && <ErrorAlert error={sessions.error} className="mb-3" />}
          <Calendar
            key={`${mode}-${targetId}`}
            initialView={view}
            initialDate={values.date || undefined}
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'timeGridDay,timeGridWeek,dayGridMonth',
            }}
            dayMaxEvents={4}
            events={events}
            datesSet={handleDatesSet}
            eventClick={handleClick}
          />
        </>
      )}

      {selected && (
        <SessionDialog
          entry={selected}
          title={titleOf(selected)}
          canEdit={isOffice && selected.branchId === current.id}
          teachers={(teachers.data ?? []).map((t) => ({ id: t.id, label: t.name }))}
          classrooms={(classrooms.data ?? []).map((r) => ({ id: r.id, label: r.name }))}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
