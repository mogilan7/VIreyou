import type { ReactNode } from 'react';
import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-001.1 / FREE FOREVER — Dedicated minimal shell for the free tools section.
 * Deliberately does NOT reuse PublicNavbar/PublicFooter: those contain tariff links ("Цены"),
 * a consultation CTA and offer text. This shell has no ads, no subscription offers and no paid CTAs.
 */
export default function ToolsShell({
  locale,
  switchPath,
  children,
}: {
  locale: ToolLocale;
  /** Path after the locale segment, e.g. "/tools" or "/tools/fatigue". */
  switchPath: string;
  children: ReactNode;
}) {
  const ru = locale === 'ru';
  const other: ToolLocale = ru ? 'en' : 'ru';
  return (
    <div className="min-h-screen bg-[#FBF9F5] flex flex-col" data-testid="tools-shell">
      <header className="border-b border-slate-200 bg-white/80 print:hidden">
        <nav
          aria-label={ru ? 'Навигация раздела' : 'Section navigation'}
          className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-sm"
        >
          <a href={`/${locale}`} className="font-bold text-[#1B3B2B] min-h-[44px] inline-flex items-center">
            VIReYou
          </a>
          <div className="flex items-center gap-4">
            <a href={`/${locale}/tools`} className="min-h-[44px] inline-flex items-center text-slate-800 hover:underline">
              {ru ? 'Инструменты' : 'Tools'}
            </a>
            <a href={`/${locale}/diagnostics`} className="min-h-[44px] inline-flex items-center text-slate-800 hover:underline">
              {ru ? 'Диагностика' : 'Diagnostics'}
            </a>
            <a
              href={`/${other}${switchPath}`}
              hrefLang={other}
              aria-label={ru ? 'Switch language to English' : 'Переключить язык на русский'}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center font-bold text-slate-600"
            >
              {other.toUpperCase()}
            </a>
          </div>
        </nav>
      </header>
      <main className="flex-grow w-full max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">{children}</main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-500 print:hidden">
        {ru ? 'Бесплатный раздел научных инструментов VIReYou' : 'VIReYou free scientific tools'}
      </footer>
    </div>
  );
}
