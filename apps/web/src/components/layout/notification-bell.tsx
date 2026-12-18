'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api } from '@/api/client';
import { unwrap } from '@/api/errors';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const KEY = ['me', 'notifications'] as const;

/** 站內通知：每分鐘更新一次；點通知標為已讀並前往相關頁面。 */
export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const inbox = useQuery({
    queryKey: KEY,
    queryFn: async () => unwrap(await api.GET('/me/notifications')),
    refetchInterval: 60_000,
  });
  const unread = inbox.data?.unread ?? 0;

  async function open(id: string, link: string | null) {
    await api.POST('/me/notifications/{id}/read', { params: { path: { id } } });
    await queryClient.invalidateQueries({ queryKey: KEY });
    if (link) router.push(link);
  }

  async function readAll() {
    await api.POST('/me/notifications/read-all');
    await queryClient.invalidateQueries({ queryKey: KEY });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `通知（${unread} 則未讀）` : '通知'}
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-medium text-white">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] w-80 overflow-y-auto">
        <DropdownMenuLabel className="flex items-center justify-between">
          通知
          {unread > 0 && (
            <button
              type="button"
              className="text-xs font-normal text-muted-foreground hover:underline"
              onClick={readAll}
            >
              全部標為已讀
            </button>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {inbox.data?.items.length ? (
          inbox.data.items.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="flex-col items-start gap-0.5"
              onSelect={() => void open(n.id, n.link)}
            >
              <span className={cn('text-sm', !n.readAt && 'font-semibold')}>
                {!n.readAt && <span className="mr-1 text-destructive">●</span>}
                {n.title}
              </span>
              <span className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">
                {n.body}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {formatDateTime(n.createdAt)}
              </span>
            </DropdownMenuItem>
          ))
        ) : (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">目前沒有通知</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
