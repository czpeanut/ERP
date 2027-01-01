'use client';

import { Compass } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SHOW_DEV_LOGIN } from '@/lib/auth/auth-client';

/** 試用模式：右下角固定的「回到導覽」按鈕（導覽頁與登入頁不顯示）。 */
export function TourLink() {
  const pathname = usePathname();
  if (!SHOW_DEV_LOGIN || pathname === '/tour' || pathname === '/login') return null;
  return (
    <Link
      href="/tour"
      className="fixed right-4 bottom-4 z-50 flex items-center gap-1.5 rounded-full border bg-background px-4 py-2 text-sm font-medium shadow-md hover:bg-accent print:hidden"
    >
      <Compass className="size-4" />
      回到導覽
    </Link>
  );
}
