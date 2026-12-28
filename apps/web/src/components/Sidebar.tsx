'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Clapperboard, Film, FolderOpen, Gem, ShoppingBag, Images, Languages, LayoutDashboard, Moon, Send, Settings, Sparkles, Sun } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n/client';
import { LOCALE_COOKIE } from '@/lib/i18n/translate';
import { THEME_COOKIE, type Theme } from '@/lib/theme';
import type { MessageKey } from '@/lib/i18n/en';

const NAV: { href: string; key: MessageKey; icon: typeof LayoutDashboard; soon?: boolean }[] = [
  { href: '/', key: 'nav.dashboard', icon: LayoutDashboard },
  { href: '/create', key: 'nav.create', icon: Sparkles },
  { href: '/moments', key: 'nav.moments', icon: Gem },
  { href: '/compile', key: 'nav.compile', icon: Film },
  { href: '/shop', key: 'nav.shop', icon: ShoppingBag },
  { href: '/library', key: 'nav.library', icon: Images },
  { href: '/projects', key: 'nav.projects', icon: FolderOpen },
  { href: '/publish', key: 'nav.publish', icon: Send },
  { href: '/settings', key: 'nav.settings', icon: Settings },
];

export function Sidebar({ initialTheme }: { initialTheme: Theme }) {
  const pathname = usePathname();
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const switchTheme = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    setTheme(next);
  };
  const switchLocale = () => {
    document.cookie = `${LOCALE_COOKIE}=${locale === 'en' ? 'vi' : 'en'}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  };
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel px-3 py-5 max-md:w-16 max-md:px-2">
      <Link href="/" className="mb-8 flex items-center gap-2.5 px-2 text-fg">
        <span className="grid size-9 place-items-center rounded-xl bg-primary text-on-primary">
          <Clapperboard size={20} aria-hidden />
        </span>
        <span className="text-base font-bold tracking-tight max-md:hidden">{t('app.name')}</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
        {NAV.map(({ href, key, icon: Icon, soon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          if (soon)
            return (
              <span key={href} className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm text-muted/60" aria-disabled>
                <Icon size={18} aria-hidden />
                <span className="max-md:hidden">{t(key)}</span>
                <span className="ml-auto rounded bg-card px-1.5 py-0.5 text-[11px] max-md:hidden">{t('nav.soon')}</span>
              </span>
            );
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 ${
                active ? 'bg-primary/15 text-primary' : 'text-muted hover:bg-card hover:text-fg'
              }`}
            >
              <Icon size={18} aria-hidden />
              <span className="max-md:hidden">{t(key)}</span>
            </Link>
          );
        })}
      </nav>
      <button type="button" onClick={switchTheme} className="btn-ghost justify-start max-md:px-2" aria-label={t(theme === 'dark' ? 'theme.light' : 'theme.dark')}>
        {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
        <span className="max-md:hidden">{t(theme === 'dark' ? 'theme.light' : 'theme.dark')}</span>
      </button>
      <button type="button" onClick={switchLocale} className="btn-ghost justify-start max-md:px-2" aria-label={t('lang.switch')}>
        <Languages size={16} aria-hidden />
        <span className="max-md:hidden">{t('lang.switch')}</span>
      </button>
    </aside>
  );
}
