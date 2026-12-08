'use client';

import { useState, type ReactNode } from 'react';
import { Menu, User, X } from 'lucide-react';
import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-003 — Brand-consistent shell for the free scientific tools section.
 * Reuses VIReYou's exact logo, typography, colors, and navigation conventions while
 * strictly omitting /pricing, /#contact consultation CTAs, ads, and subscription offers (FREE FOREVER).
 */
export default function ToolsShell({
  locale,
  switchPath,
  children,
}: {
  locale: ToolLocale;
  switchPath: string;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ru = locale === 'ru';
  const other: ToolLocale = ru ? 'en' : 'ru';

  const navItems = [
    { href: `/${locale}`, label: ru ? 'Главная' : 'Home' },
    { href: `/${locale}/tools`, label: ru ? 'Инструменты' : 'Tools' },
    { href: `/${locale}/diagnostics`, label: ru ? 'Диагностика' : 'Diagnostics' },
  ];

  return (
    <div className="min-h-screen bg-brand-bg flex flex-col text-brand-text" data-testid="tools-shell">
      <header
        data-testid="tools-header"
        className="sticky top-0 z-[140] w-full py-2 px-4 sm:px-6 lg:px-10 flex items-center justify-between bg-brand-bg/85 backdrop-blur-[10px] border-b border-brand-sage/20 print:hidden"
      >
        <div className="flex items-center shrink-0">
          <a
            href={`/${locale}`}
            aria-label="VIReYou Home"
            className="inline-flex items-center min-h-[44px]"
          >
            <div className="relative h-11 w-28 sm:h-12 sm:w-32 lg:h-14 lg:w-36">
              <img
                src="/logo.png"
                alt="VIReYou Logo"
                className="h-full w-full object-contain mix-blend-multiply brightness-[1.05] contrast-[1.05]"
              />
            </div>
          </a>
        </div>

        {/* Desktop navigation */}
        <nav
          aria-label={ru ? 'Навигация раздела' : 'Section navigation'}
          className="hidden md:flex items-center gap-6 text-xs tracking-widest font-semibold text-brand-gray-dark uppercase"
        >
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-brand-forest transition-colors min-h-[40px] inline-flex items-center"
            >
              {item.label}
            </a>
          ))}
          <div className="flex items-center gap-1 pl-2 border-l border-brand-sage/30">
            <a
              href={`/${other}${switchPath}`}
              hrefLang={other}
              aria-label={ru ? 'Switch language to English' : 'Переключить язык на русский'}
              className="text-brand-gray/80 hover:text-brand-forest font-bold inline-flex items-center justify-center text-[11px] tracking-widest min-h-[40px] min-w-[40px] px-2"
            >
              {other.toUpperCase()}
            </a>
            <a
              href={`/${locale}/cabinet`}
              aria-label={ru ? 'Личный кабинет' : 'Personal Account'}
              className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-brand-gray-dark hover:text-brand-forest rounded-full"
            >
              <User size={18} />
            </a>
          </div>
        </nav>

        {/* Compact mobile header controls */}
        <div className="flex md:hidden items-center gap-1">
          <a
            href={`/${other}${switchPath}`}
            hrefLang={other}
            aria-label={ru ? 'Switch language to English' : 'Переключить язык на русский'}
            className="text-brand-forest/80 font-bold inline-flex items-center justify-center text-xs min-h-[44px] min-w-[44px] px-2"
          >
            {other.toUpperCase()}
          </a>
          <a
            href={`/${locale}/cabinet`}
            aria-label={ru ? 'Личный кабинет' : 'Personal Account'}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-brand-gray-dark hover:text-brand-forest rounded-full"
          >
            <User size={20} />
          </a>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? (ru ? 'Закрыть меню' : 'Close menu') : (ru ? 'Открыть меню' : 'Open menu')}
            aria-expanded={menuOpen}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-brand-gray-dark rounded-full"
          >
            {menuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      {menuOpen && (
        <div
          className="md:hidden border-b border-brand-sage/20 bg-brand-bg px-4 py-3 flex flex-col gap-1 print:hidden"
          data-testid="tools-mobile-menu"
        >
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className="min-h-[44px] flex items-center font-serif text-lg text-brand-forest px-2"
            >
              {item.label}
            </a>
          ))}
        </div>
      )}

      <main className="flex-grow w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">{children}</main>

      <footer className="border-t border-brand-sage/20 py-4 text-center text-xs text-brand-gray print:hidden">
        {ru ? 'Бесплатные научные инструменты VIReYou' : 'VIReYou free scientific tools'}
      </footer>
    </div>
  );
}
