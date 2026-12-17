'use client';

import { useState } from 'react';
import type { components } from '@/api/schema';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { formatWeekdayShort } from '@/lib/format';
import { DAY_PARTS, DAY_PART_LABELS, WEEKDAY_ORDER, type DayPart } from '@/lib/schedule-plans';

type Preference = components['schemas']['SchedulePreferenceDto'];
type Cell = { willing: boolean; note: string };

const key = (weekday: number, dayPart: DayPart) => `${weekday}-${dayPart}`;

/**
 * 分校排課意願：7 天 × 早／午／晚，勾選表示願意在這個時段排課，可加備註。
 * 未填過的時段視為未表示意願（不勾選）。
 */
export function PreferenceGrid({
  preferences,
  editable,
  saving,
  onSave,
}: {
  preferences: Preference[];
  editable: boolean;
  saving?: boolean;
  onSave?: (items: Preference[]) => void;
}) {
  const initial = () =>
    new Map<string, Cell>(
      preferences.map((p) => [
        key(p.weekday, p.dayPart),
        { willing: p.willing, note: p.note ?? '' },
      ]),
    );
  const savedKeys = new Set(preferences.map((p) => key(p.weekday, p.dayPart)));
  const [cells, setCells] = useState(initial);
  const [dirty, setDirty] = useState(false);

  const update = (k: string, patch: Partial<Cell>) => {
    setCells((prev) => {
      const next = new Map(prev);
      next.set(k, { willing: false, note: '', ...prev.get(k), ...patch });
      return next;
    });
    setDirty(true);
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full min-w-[720px] text-sm" aria-label="排課意願">
          <thead className="bg-muted/50">
            <tr>
              <th className="w-14 p-2 text-left font-medium">時段</th>
              {WEEKDAY_ORDER.map((d) => (
                <th key={d} className="p-2 text-left font-medium">
                  週{formatWeekdayShort(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAY_PARTS.map((part) => (
              <tr key={part} className="border-t align-top">
                <th scope="row" className="p-2 text-left font-medium">
                  {DAY_PART_LABELS[part]}
                </th>
                {WEEKDAY_ORDER.map((d) => {
                  const k = key(d, part);
                  const cell = cells.get(k);
                  const label = `週${formatWeekdayShort(d)}${DAY_PART_LABELS[part]}`;
                  return (
                    <td key={d} className={cell?.willing ? 'bg-emerald-50 p-2' : 'p-2'}>
                      {editable ? (
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5">
                            <Checkbox
                              checked={cell?.willing ?? false}
                              onCheckedChange={(v) => update(k, { willing: v === true })}
                              aria-label={`${label}願意排課`}
                            />
                            <span className="text-xs">願意</span>
                          </label>
                          <Input
                            aria-label={`${label}備註`}
                            className="h-7 px-2 text-xs"
                            placeholder="備註"
                            value={cell?.note ?? ''}
                            onChange={(e) => update(k, { note: e.target.value })}
                          />
                        </div>
                      ) : (
                        <div className="space-y-0.5 text-xs">
                          <div>{cell ? (cell.willing ? '✓ 願意' : '✗ 不願意') : '—'}</div>
                          {cell?.note && <div className="text-muted-foreground">{cell.note}</div>}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={!dirty || saving}
            onClick={() =>
              onSave?.(
                // 伺服器上已有的時段（含明確「不願意」）一律送回；新勾選後又取消、沒備註的不送
                [...cells.entries()]
                  .filter(([k, c]) => savedKeys.has(k) || c.willing || c.note.trim())
                  .map(([k, c]) => {
                    const [weekday, dayPart] = k.split('-') as [string, DayPart];
                    return {
                      weekday: Number(weekday),
                      dayPart,
                      willing: c.willing,
                      note: c.note.trim() || null,
                    };
                  }),
              )
            }
          >
            儲存排課意願
          </Button>
          {dirty && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setCells(initial());
                setDirty(false);
              }}
            >
              還原
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
