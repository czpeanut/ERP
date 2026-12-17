'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/** 選項清單：老師、教室、班級（各取前 100 筆，啟用中）。 */
export function useTeacherOptions(enabled = true) {
  return useQuery({
    queryKey: ['teachers', 'options'],
    queryFn: async () =>
      unwrap(await api.GET('/teachers', { params: { query: { pageSize: 100 } } })).items,
    enabled,
  });
}

export function useClassroomOptions(enabled = true) {
  return useQuery({
    queryKey: ['classrooms', 'options'],
    queryFn: async () =>
      unwrap(await api.GET('/classrooms', { params: { query: { pageSize: 100 } } })).items,
    enabled,
  });
}

export function useClassOptions(enabled = true) {
  return useQuery({
    queryKey: ['classes', 'options'],
    queryFn: async () =>
      unwrap(await api.GET('/classes', { params: { query: { pageSize: 100 } } })).items,
    enabled,
  });
}

interface Option {
  id: string;
  label: string;
}

/** 通用的下拉選單；`allowNone` 時多一個「不指定」選項（值為空字串）。 */
export function OptionSelect({
  id,
  value,
  onChange,
  options,
  loading,
  placeholder = '請選擇',
  allowNone,
  noneLabel = '不指定',
  className = 'w-full',
  'aria-label': ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  loading?: boolean;
  placeholder?: string;
  allowNone?: boolean;
  noneLabel?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const NONE = '__none__';
  return (
    <Select
      value={value === '' && allowNone ? NONE : value}
      onValueChange={(v) => onChange(v === NONE ? '' : v)}
    >
      <SelectTrigger id={id} className={className} aria-label={ariaLabel}>
        <SelectValue placeholder={loading ? '載入中…' : placeholder} />
      </SelectTrigger>
      <SelectContent>
        {allowNone && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
