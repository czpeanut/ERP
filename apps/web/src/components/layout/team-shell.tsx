'use client';

import { ArrowLeft, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { isHqAdmin } from '@/lib/auth/permissions';
import { ROLE_LABELS } from '@/lib/labels';
import { useTeam } from '@/lib/team/team-provider';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { NotificationBell } from './notification-bell';
import { UserMenu } from './user-menu';

/** 團隊頁面的版面：上方團隊切換、回到分校系統（有分校角色時）與使用者選單。 */
export function TeamShell({ children }: { children: React.ReactNode }) {
  const user = useCurrentUser();
  const { teams, current, switchTeam } = useTeam();
  const hasBranch = isHqAdmin(user) || user.roles.some((r) => r.branchId !== null);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-14 items-center gap-3 border-b bg-background px-4">
        {hasBranch && (
          <Button variant="ghost" size="sm" asChild>
            <Link href="/">
              <ArrowLeft className="size-4" />
              分校系統
            </Link>
          </Button>
        )}
        <span className="font-semibold">團隊管理</span>
        {teams.length > 1 ? (
          <Select value={current.id} onValueChange={switchTeam}>
            <SelectTrigger className="w-56" aria-label="切換團隊">
              <UsersRound className="size-4 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {teams.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="flex items-center gap-2 text-sm">
            <UsersRound className="size-4 text-muted-foreground" />
            {current.name}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          <NotificationBell />
          <UserMenu roleText={isHqAdmin(user) ? ROLE_LABELS.HQ_ADMIN : ROLE_LABELS.TEAM_LEADER} />
        </div>
      </header>
      <TeamNav />
      <main key={current.id} className="flex-1 p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}

const TEAM_NAV = [
  { href: '/team', label: '成員' },
  { href: '/team/plan-reviews', label: '課表校稿' },
  { href: '/team/books', label: '書單' },
  { href: '/team/tasks', label: '任務' },
  { href: '/team/monthly-reports', label: '月報' },
];

function TeamNav() {
  const pathname = usePathname();
  return (
    <nav className="flex gap-1 border-b px-4" aria-label="團隊功能">
      {TEAM_NAV.map((item) => {
        const active =
          item.href === '/team' ? pathname === '/team' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm',
              active
                ? 'border-primary font-medium'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
