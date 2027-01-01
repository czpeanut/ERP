import type { Metadata } from 'next';
import './globals.css';
import { TourLink } from '@/components/common/tour-link';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: '補習班 ERP',
  description: '學費帳務與老師時段管理',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body className="min-h-screen bg-muted/40 text-foreground antialiased">
        <Providers>
          {children}
          <TourLink />
        </Providers>
      </body>
    </html>
  );
}
