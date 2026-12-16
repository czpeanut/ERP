import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '補習班 ERP',
  description: '學費帳務與老師時段管理',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
