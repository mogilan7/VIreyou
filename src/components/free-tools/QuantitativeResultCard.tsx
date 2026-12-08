import type { FreeToolDefinition, ToolLocale, ToolScoreResult } from '@/lib/free-tools/types';

/** DEV-TOOLS-002.1 — Universal quantitative result component (server/client safe). */
export default function QuantitativeResultCard({
  def,
  result,
  locale,
  measuredAtIso,
}: {
  def: FreeToolDefinition;
  result: ToolScoreResult;
  locale: ToolLocale;
  measuredAtIso?: string;
}) {
  const ru = locale === 'ru';
  const ad = def.adaptations[locale];

  return (
    <section
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
      data-testid="quantitative-result"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold text-slate-900">
          {ru ? 'Количественный результат' : 'Quantitative result'}
        </h3>
        <span className="text-xs text-slate-500">
          {def.instrumentVersion} · {ad.languageVersion}
          {measuredAtIso ? ` · ${new Date(measuredAtIso).toLocaleDateString(ru ? 'ru-RU' : 'en-US')}` : ''}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {result.metrics.map((m) => {
          const mDef = def.scoring.metrics.find((x) => x.key === m.key);
          return (
            <div
              key={m.key}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
              data-testid={`metric-${m.key}`}
            >
              <p className="text-xs text-slate-600">{mDef?.label[locale] ?? m.key}</p>
              <p className="text-3xl font-extrabold text-[#1B3B2B]">
                {m.display}
                <span className="text-sm font-medium text-slate-500">
                  {' '}
                  / {m.max} ({m.min}–{m.max})
                </span>
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

