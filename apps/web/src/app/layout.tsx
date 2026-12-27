import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Sidebar } from '@/components/Sidebar';
import { I18nProvider } from '@/lib/i18n/client';
import { getLocale } from '@/lib/server';

export const metadata: Metadata = {
  title: { default: 'Video Studio', template: '%s · Video Studio' },
  description: 'Local AI video tool: your clips to short videos, on your Mac.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider locale={locale}>
          <div className="flex h-dvh overflow-hidden">
            <Sidebar />
            <main className="flex-1 overflow-y-auto">{children}</main>
          </div>
        </I18nProvider>
      </body>
    </html>
  );
}
