'use client';

import { OptionSelect } from '@/components/common/entity-selects';
import { todayTaipei } from '@/lib/dates';
import { addMonths, monthLabel } from '@/lib/ops';

/** 月份選單：最近 13 個月（含本月）。 */
export function MonthSelect({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  const current = todayTaipei().slice(0, 7);
  const months = Array.from({ length: 13 }, (_, i) => addMonths(current, -i));
  return (
    <OptionSelect
      aria-label="月份"
      className="w-44"
      value={value}
      onChange={onChange}
      options={months.map((m) => ({ id: m, label: monthLabel(m) }))}
    />
  );
}

/** 預設月份：上個月。 */
export const defaultMonth = () => addMonths(todayTaipei().slice(0, 7), -1);
