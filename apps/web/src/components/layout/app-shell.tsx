'use client';

import { Menu } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useCurrentUser } from '@/lib/auth/auth-provider';
import { isHqAdmin, rolesInBranch } from '@/lib/auth/permissions';
import { useBranch } from '@/lib/branch/branch-provider';
import { ROLE_LABELS } from '@/lib/labels';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { BranchSwitcher } from './branch-switcher';
import { SidebarNav } from './sidebar-nav';
import { NotificationBell } from './notification-bell';
import { UserMenu } from './user-menu';

/** 登入後所有頁面共用的版面：左側選單、上方分校切換與使用者選單。 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { current } = useBranch();
  const user = useCurrentUser();
  const [menuOpen, setMenuOpen] = useState(false);
  const roleText = isHqAdmin(user)
    ? ROLE_LABELS.HQ_ADMIN
    : rolesInBranch(user, current.id)
        .map((r) => ROLE_LABELS[r])
        .join('、');

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 border-r bg-background md:block">
        <div className="flex h-14 items-center border-b px-5">
          <Link href="/" className="font-semibold">
            補習班 ERP
          </Link>
        </div>
        <SidebarNav />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-2 border-b bg-background px-4">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="開啟選單">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetHeader className="border-b">
                <SheetTitle>補習班 ERP</SheetTitle>
              </SheetHeader>
              <SidebarNav onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>
          <BranchSwitcher />
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <UserMenu roleText={roleText} />
          </div>
        </header>
        {/* 以分校 ID 為 key：切換分校時頁面重新掛載，表單與篩選條件不會殘留 */}
        <main key={current.id} className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
