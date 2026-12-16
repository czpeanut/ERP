'use client';

import { LogOut, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { AUTH_MODE, useAuth, useCurrentUser } from '@/lib/auth/auth-provider';
import { rolesInBranch, isHqAdmin } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { ROLE_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function UserMenu() {
  const router = useRouter();
  const { logout } = useAuth();
  const user = useCurrentUser();
  const { current } = useBranch();

  const roleText = isHqAdmin(user)
    ? ROLE_LABELS.HQ_ADMIN
    : rolesInBranch(user, current.id)
        .map((r) => ROLE_LABELS[r])
        .join('、');

  async function handleLogout() {
    await logout();
    router.replace('/login');
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label="使用者選單" data-testid="user-menu">
          <UserRound className="size-4" />
          <span className="hidden max-w-32 truncate sm:inline">
            {user.name ?? '開發模式使用者'}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="space-y-0.5">
          <p>{user.name ?? '開發模式使用者'}</p>
          {roleText && <p className="text-xs font-normal text-muted-foreground">{roleText}</p>}
          {AUTH_MODE === 'dev' && (
            <p className="truncate font-mono text-xs font-normal text-muted-foreground">
              {user.id}
            </p>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={handleLogout}>
          <LogOut className="size-4" />
          登出
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
