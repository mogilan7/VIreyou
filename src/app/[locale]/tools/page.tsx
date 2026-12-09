import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ToolsShell from '@/components/free-tools/ToolsShell';
import ToolsViewTracker from '@/components/free-tools/ToolsViewTracker';
import ClosedPreviewNotice from '@/components/free-tools/ClosedPreviewNotice';
import { FREE_TOOLS_NOTICE_TEXT } from '@/components/free-tools/ToolNotice';
import { getIndexableToolPaths, getVisibleCatalog, isSyntheticPreviewEnvOpen } from '@/lib/free-tools/catalog';
import { resolveToolViewer } from '@/lib/free-tools/viewer';
import type { ToolLocale } from '@/lib/free-tools/types';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const indexable = getIndexableToolPaths().some((p) => p.startsWith(`/${locale}/tools/`));
  return {
    title: locale === 'en' ? 'Free scientific tools | VIReYou' : 'Бесплатные научные инструменты | VIReYou',
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function ToolsIndexPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  const locale: ToolLocale = raw === 'en' ? 'en' : 'ru';
  const ru = locale === 'ru';

  const viewer = await resolveToolViewer();
  const catalog = getVisibleCatalog(locale, viewer);

  if (catalog.length === 0) {
    // Empty section is never opened in production; only the protected Preview shows a closed screen.
    if (!isSyntheticPreviewEnvOpen()) notFound();
    return (
      <ToolsShell locale={locale} switchPath="/tools">
        <ClosedPreviewNotice locale={locale} signedIn={Boolean(viewer.userId)} />
      </ToolsShell>
    );
  }

  return (
    <ToolsShell locale={locale} switchPath="/tools">
      <ToolsViewTracker event="free_tools_view" locale={locale} />
      <header className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
          {ru ? 'Бесплатные научные инструменты' : 'Free scientific tools'}
        </h1>
        <p className="text-sm text-slate-700">{FREE_TOOLS_NOTICE_TEXT[locale][0]}</p>
      </header>

      {catalog.map(({ category, tools }) => (
        <section key={category.id} aria-labelledby={`cat-${category.id}`} className="space-y-3" data-testid="tools-category">
          <div>
            <h2 id={`cat-${category.id}`} className="text-lg font-bold text-slate-900">
              {category.title[locale]}
            </h2>
            <p className="text-sm text-slate-600">{category.description[locale]}</p>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {tools.map(({ def, decision }) => (
              <li key={def.toolId}>
                <a
                  href={`/${locale}/tools/${def.slug}`}
                  data-testid={`tool-card-${def.toolId}`}
                  className={`block h-full rounded-3xl bg-white p-5 hover:shadow-md transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3B2B] ${
                    def.isSynthetic ? 'border-2 border-dashed border-amber-300' : 'border border-slate-200'
                  }`}
                >
                  {def.isSynthetic && (
                    <span className="inline-block mb-2 text-[10px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                      {ru ? 'Демонстрационный тест · закрытый доступ' : 'Demonstration test · restricted access'}
                    </span>
                  )}
                  <h3 className="font-bold text-slate-900">{def.adaptations[locale].title}</h3>
                  <p className="text-sm text-slate-600 mt-1">{def.adaptations[locale].description}</p>
                  <p className="text-xs text-slate-500 mt-3">
                    {ru ? 'Открыть' : 'Open'} →
                    {decision.mode === 'SYNTHETIC_GUEST_SIM' ? (ru ? ' (режим гостя)' : ' (guest mode)') : ''}
                  </p>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </ToolsShell>
  );
}
