import { DataTable } from '@/components/common/data-table';
import { formatDate, formatMinuteOfDay, formatWeekday } from '@/lib/format';
import type { PlanScheduleEntry } from '@/lib/schedule-plans';

/** 課表版本中的課（班級 × 星期 × 時段 × 講師），團隊校稿與講師校稿共用。 */
export function PlanEntriesTable({
  entries,
  label,
  showBranch,
  showTeacher = true,
  empty = '沒有課',
}: {
  entries: PlanScheduleEntry[] | undefined;
  label: string;
  showBranch?: boolean;
  showTeacher?: boolean;
  empty?: string;
}) {
  return (
    <DataTable
      aria-label={label}
      rows={entries}
      rowKey={(e) => `${e.classId}-${e.weekday}-${e.startMinute}-${e.teacherId}`}
      empty={empty}
      columns={[
        ...(showBranch ? [{ header: '分校', cell: (e: PlanScheduleEntry) => e.branchName }] : []),
        { header: '星期', cell: (e) => formatWeekday(e.weekday) },
        {
          header: '時間',
          cell: (e) => `${formatMinuteOfDay(e.startMinute)}–${formatMinuteOfDay(e.endMinute)}`,
        },
        { header: '班級', cell: (e) => e.className },
        ...(showTeacher ? [{ header: '講師', cell: (e: PlanScheduleEntry) => e.teacherName }] : []),
        { header: '教室', cell: (e) => e.classroomName ?? '—' },
        {
          header: '生效期間',
          cell: (e) =>
            `${formatDate(e.effectiveFrom)} – ${e.effectiveTo ? formatDate(e.effectiveTo) : '結業'}`,
        },
      ]}
    />
  );
}
