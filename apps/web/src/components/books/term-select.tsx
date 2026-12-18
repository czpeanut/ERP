'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { termLabel, termOptions } from '@/lib/books';

/** 學期選單（上一學期到下兩學期）。 */
export function TermSelect({
  value,
  onChange,
  id,
  allowAll,
}: {
  value: string;
  onChange: (term: string) => void;
  id?: string;
  /** 顯示「全部學期」（值為空字串） */
  allowAll?: boolean;
}) {
  const options = termOptions();
  if (value && !options.includes(value)) options.unshift(value);
  return (
    <Select value={value || 'all'} onValueChange={(v) => onChange(v === 'all' ? '' : v)}>
      <SelectTrigger id={id} className="w-52" aria-label="學期">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allowAll && <SelectItem value="all">全部學期</SelectItem>}
        {options.map((t) => (
          <SelectItem key={t} value={t}>
            {termLabel(t)}（{t}）
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
