import type { FreeToolDefinition, ToolLocale } from '@/lib/free-tools/types';

/** DEV-TOOLS-002.3 — Limitations & scientific provenance component. */
export default function ToolLimitationsCard({
  def,
  locale,
}: {
  def: FreeToolDefinition;
  locale: ToolLocale;
}) {
  const ru = locale === 'ru';
  const ad = def.adaptations[locale];

  return (
    <section
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-3"
      data-testid="tool-limitations"
    >
      <h3 className="text-lg font-bold text-slate-900">
        {ru ? 'Ограничения методики' : 'Methodology limitations'}
      </h3>
      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
        {ad.limitations.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">
        {ru ? 'Целевая группа' : 'Target population'}: {ad.targetPopulation} ·{' '}
        {ru ? 'Период оценки' : 'Recall period'}: {ad.recallPeriod}
      </p>
    </section>
  );
}

