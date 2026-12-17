'use client';

import zhTwLocale from '@fullcalendar/core/locales/zh-tw';
import dayGridPlugin from '@fullcalendar/daygrid';
import interactionPlugin from '@fullcalendar/interaction';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { forwardRef, type ComponentProps } from 'react';

type CalendarProps = Omit<ComponentProps<typeof FullCalendar>, 'plugins' | 'timeZone' | 'locale'>;

/**
 * 共用的 FullCalendar 設定：繁體中文、24 小時制。
 *
 * 時區一律 `UTC`，事件時間要先用 `lib/calendar-time.ts` 的 `isoToCalendar()` 平移成台北牆上時間，
 * 拖拉後再用 `calendarToIso()` 換回。這樣不論使用者電腦設在哪個時區，看到的都是台北時間。
 */
export const Calendar = forwardRef<FullCalendar, CalendarProps>(function Calendar(props, ref) {
  return (
    <div className="erp-calendar rounded-md border bg-background p-2 text-sm">
      <FullCalendar
        ref={ref}
        plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
        locale={zhTwLocale}
        timeZone="UTC"
        firstDay={1}
        height="auto"
        allDaySlot={false}
        nowIndicator={false}
        slotMinTime="07:00:00"
        slotMaxTime="23:00:00"
        slotDuration="00:30:00"
        snapDuration="00:15:00"
        eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
        {...props}
      />
    </div>
  );
});
