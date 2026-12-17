'use client';

import type { EventChangeArg, EventClickArg, EventInput } from '@fullcalendar/core';
import type { DateSelectArg } from '@fullcalendar/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import type { components } from '@/api/schema';
import { Calendar } from '@/components/calendar/calendar';
import { ErrorAlert } from '@/components/common/error-alert';
import { showErrorToast } from '@/components/common/error-toast';
import { useBranch } from '@/lib/branch/branch-provider';
import {
  calendarToWeeklySlot,
  REFERENCE_WEEK_START,
  weeklySlotToCalendar,
} from '@/lib/calendar-time';
import { todayTaipei } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { useApiMutation } from '@/lib/use-api-mutation';
import { RuleDialog, type RuleDraft } from './rule-dialog';

type Rule = components['schemas']['AvailabilityRuleDto'];

const COLORS = {
  any: '#0f766e',
  current: '#2563eb',
  other: '#94a3b8',
};

/** 每週固定可授課時段，畫在一個「參考週」上：拖拉選取新增、拖動移動、拉邊調整長度、點擊編輯。 */
export function WeeklyRules({
  teacherId,
  teacherName,
}: {
  teacherId: string;
  teacherName: string;
}) {
  const { current, branches } = useBranch();
  const [dialog, setDialog] = useState<{ rule: Rule | null; draft: RuleDraft | null } | null>(null);
  const today = todayTaipei();

  const rules = useQuery({
    queryKey: ['availability', teacherId, 'rules'],
    queryFn: async () =>
      unwrap(
        await api.GET('/teachers/{teacherId}/availability-rules', {
          params: { path: { teacherId } },
        }),
      ),
  });

  // 已結束的時段不畫在日曆上
  const active = (rules.data ?? []).filter((r) => !r.effectiveTo || r.effectiveTo >= today);
  const future = active.filter((r) => r.effectiveFrom > today);

  const move = useApiMutation({
    mutationFn: async ({ rule, slot }: { rule: Rule; slot: RuleDraft }) =>
      unwrap(
        await api.PATCH('/teachers/{teacherId}/availability-rules/{ruleId}', {
          params: { path: { teacherId, ruleId: rule.id } },
          body: slot,
        }),
      ),
    invalidate: [['availability', teacherId]],
    successMessage: '已更新時段',
    toastOnError: false,
  });

  const branchLabel = (branchId: string | null) =>
    branchId === null
      ? '所有分校'
      : branchId === current.id
        ? `僅${current.name}`
        : `僅${branches.find((b) => b.id === branchId)?.name ?? '其他分校'}`;

  const events: EventInput[] = active.map((r) => {
    const { start, end } = weeklySlotToCalendar(r.weekday, r.startMinute, r.endMinute);
    const editable = r.branchId === null || r.branchId === current.id;
    const color =
      r.branchId === null ? COLORS.any : r.branchId === current.id ? COLORS.current : COLORS.other;
    return {
      id: r.id,
      start,
      end,
      title: `${branchLabel(r.branchId)}${r.effectiveFrom > today ? `（${formatDate(r.effectiveFrom)} 起）` : ''}`,
      backgroundColor: color,
      editable,
      extendedProps: { rule: r },
    };
  });

  function handleSelect(arg: DateSelectArg) {
    arg.view.calendar.unselect();
    const slot = calendarToWeeklySlot(arg.start, arg.end);
    if (!slot) return showErrorToast('時段不能跨日，請在同一天內拖拉');
    setDialog({ rule: null, draft: slot });
  }

  function handleChange(arg: EventChangeArg) {
    const rule = arg.event.extendedProps.rule as Rule;
    const slot =
      arg.event.start && arg.event.end
        ? calendarToWeeklySlot(arg.event.start, arg.event.end)
        : null;
    if (!slot) {
      arg.revert();
      return showErrorToast('時段不能跨日');
    }
    move.mutate({ rule, slot }, { onError: (e) => (arg.revert(), showErrorToast(e)) });
  }

  function handleClick(arg: EventClickArg) {
    const rule = arg.event.extendedProps.rule as Rule;
    if (rule.branchId !== null && rule.branchId !== current.id) return;
    setDialog({ rule, draft: null });
  }

  return (
    <section aria-labelledby="weekly-title">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <h2 id="weekly-title" className="text-lg font-semibold">
          {teacherName} 的每週可授課時段
        </h2>
        <ul className="flex gap-3 text-xs text-muted-foreground">
          <Legend color={COLORS.any} label="所有分校" />
          <Legend color={COLORS.current} label={`僅${current.name}`} />
          <Legend color={COLORS.other} label="僅其他分校（在該分校編輯）" />
        </ul>
      </div>
      {rules.isError ? (
        <ErrorAlert error={rules.error} />
      ) : (
        <Calendar
          initialView="timeGridWeek"
          initialDate={REFERENCE_WEEK_START}
          headerToolbar={false}
          dayHeaderFormat={{ weekday: 'short' }}
          selectable
          selectMirror
          editable
          eventOverlap
          events={events}
          select={handleSelect}
          eventChange={handleChange}
          eventClick={handleClick}
        />
      )}
      {future.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          標示「起」的時段尚未生效。已結束的時段不顯示。
        </p>
      )}
      {dialog && (
        <RuleDialog
          teacherId={teacherId}
          branchName={current.name}
          rule={dialog.rule}
          draft={dialog.draft}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <li className="flex items-center gap-1">
      <span className="inline-block size-3 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </li>
  );
}
