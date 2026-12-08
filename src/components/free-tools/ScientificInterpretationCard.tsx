import type { ResolvedInterpretation } from '@/lib/free-tools/report';
import type { ToolLocale } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-002.2 — Scientifically approved interpretation component.
 * Never renders clinical thresholds or categories for synthetic or unapproved instruments.
 */
export default function ScientificInterpretationCard({
  interpretation,
  locale,
}: {
  interpretation: ResolvedInterpretation;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';

  return (
    <section
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-2"
      data-testid="scientific-interpretation"
    >
      <h3 className="text-lg font-bold text-slate-900">
        {ru ? 'Научная интерпретация' : 'Scientific interpretation'}
      </h3>
      {interpretation.approved ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
          <p className="font-bold text-emerald-950">{interpretation.label}</p>
          <p className="text-sm text-emerald-900">{interpretation.summary}</p>
          <p className="text-xs text-emerald-800">
            {ru ? 'Научный контракт' : 'Scientific contract'}: {interpretation.contractVersion}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-1">
          <p className="font-semibold text-amber-950">{interpretation.headline}</p>
          <p className="text-sm text-amber-900">{interpretation.explanation}</p>
        </div>
      )}
    </section>
  );
}

