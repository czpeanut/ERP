'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { canAccess } from '@/lib/auth/permissions';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { useBranch } from '@/lib/branch/branch-provider';
import { isActive, NAV_GROUPS } from '@/lib/navigation';
import { cn } from '@/lib/utils';

/** 依目前使用者在目前分校的角色顯示選單。 */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const user = useCurrentUser();
  const { current } = useBranch();

  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => canAccess(user, current.id, item)),
  })).filter((g) => g.items.length > 0);

  return (
    <nav aria-label="主選單" className="flex flex-col gap-4 p-3">
      {groups.map((group) => (
        <div key={group.label ?? 'root'}>
          {group.label && (
            <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
          )}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href, pathname);
              const base = 'flex items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors';
              return (
                <li key={item.href}>
                  {item.ready ? (
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        base,
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'text-foreground hover:bg-muted',
                      )}
                    >
                      <Icon className="size-4" />
                      {item.label}
                    </Link>
                  ) : (
                    <span
                      aria-disabled="true"
                      title="即將推出"
                      className={cn(base, 'cursor-not-allowed text-muted-foreground/70')}
                    >
                      <Icon className="size-4" />
                      {item.label}
                      <span className="ml-auto text-[10px]">即將推出</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
