import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ToolsShell from '@/components/free-tools/ToolsShell';
import ToolNotice from '@/components/free-tools/ToolNotice';
import ToolRunner from '@/components/free-tools/ToolRunner';
import ClosedPreviewNotice from '@/components/free-tools/ClosedPreviewNotice';
import { isOwnerBetaEnvOpen, isSyntheticPreviewEnvOpen } from '@/lib/free-tools/catalog';
import { evaluatePublicationGate } from '@/lib/free-tools/publication-gate';
import { getToolBySlug } from '@/lib/free-tools/registry';
import { resolveToolViewer } from '@/lib/free-tools/viewer';
import type { ToolLocale } from '@/lib/free-tools/types';

type Params = Promise<{ locale: string; slug: string }>;

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale: raw, slug } = await params;
  const locale: ToolLocale = raw === 'en' ? 'en' : 'ru';
  const def = getToolBySlug(slug);
  // Indexing is allowed ONLY for fully released (PUBLIC) tools, evaluated for an anonymous visitor.
  const anon = evaluatePublicationGate({ def, locale, userId: null, role: null });
  const indexable = anon.allowed && anon.mode === 'PUBLIC';
  return {
    title: def && anon.allowed ? `${def.adaptations[locale].title} | VIReYou` : 'VIReYou',
    robots: indexable ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function ToolPage({ params }: { params: Params }) {
  const { locale: raw, slug } = await params;
  const locale: ToolLocale = raw === 'en' ? 'en' : 'ru';

  const def = getToolBySlug(slug);
  if (!def) notFound();

  const viewer = await resolveToolViewer();
  const gate = evaluatePublicationGate({ def, locale, userId: viewer.userId, role: viewer.role });

  if (!gate.allowed) {
    // Non-synthetic unreleased tools ALWAYS return hard 404.
    if (!def.isSynthetic) notFound();
    const canShowSignInGate = isSyntheticPreviewEnvOpen() || (isOwnerBetaEnvOpen() && !viewer.userId);
    if (!canShowSignInGate) notFound();
    return (
      <ToolsShell locale={locale} switchPath={`/tools/${slug}`}>
        <ClosedPreviewNotice locale={locale} signedIn={Boolean(viewer.userId)} />
      </ToolsShell>
    );
  }

  const ru = locale === 'ru';

  return (
    <ToolsShell locale={locale} switchPath={`/tools/${slug}`}>
      {def.isSynthetic && (
        <p
          role="alert"
          data-testid="tool-synthetic-warning"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-amber-900 print:hidden"
        >
          {ru
            ? 'Демонстрационный невалидированный опросник (закрытое тестирование). Не является медицинским тестом и не используется для постановки диагноза.'
            : 'Unvalidated demonstration questionnaire (closed beta). Not a medical test and must not be used for diagnosis.'}
        </p>
      )}
      <ToolRunner
        def={def}
        locale={locale}
        mode={gate.mode}
        canPersist={gate.canPersist}
        isAuthenticated={Boolean(viewer.userId)}
        userId={viewer.userId}
      />
      <ToolNotice def={def} locale={locale} />
    </ToolsShell>
  );
}
