import { formatToolNumber } from '@/lib/free-tools/summary';
import type { FreeToolDefinition, ToolLocale, ToolScoreResult } from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-004.9 — Consumer-friendly primary result card.
 * Shows ONE main metric (mean score) with a simple neutral visual scale (no diagnostic zones).
 */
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

  // Prefer mean score as the single primary consumer metric; fall back to primary metric.
  const mainMetric =
    result.metrics.find((m) => m.key === 'mean') ||
    result.metrics.find((m) => m.primary) ||
    result.metrics[0];
  const mDef = def.scoring.metrics.find((x) => x.key === mainMetric.key);
  const decimals = mDef?.decimals ?? 2;
  const display = formatToolNumber(mainMetric.value, decimals, locale);
  const span = Math.max(1, mainMetric.max - mainMetric.min);
  const pct = Math.min(100, Math.max(0, Math.round(((mainMetric.value - mainMetric.min) / span) * 100)));

  const lowLabel =
    def.scoring.scaleAxisLabels?.low[locale] ??
    (ru ? 'Менее выраженная усталость' : 'Lower fatigue');
  const highLabel =
    def.scoring.scaleAxisLabels?.high[locale] ??
    (ru ? 'Более выраженная усталость' : 'Higher fatigue');

  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
      data-testid="quantitative-result"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {ru ? 'Ваш результат' : 'Your result'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {ad.title} · {ad.recallPeriod}
            {measuredAtIso ? ` · ${new Date(measuredAtIso).toLocaleDateString(ru ? 'ru-RU' : 'en-US')}` : ''}
          </p>
        </div>
      </div>

      <div
        className="rounded-2xl border border-slate-200 bg-brand-bg p-4 sm:p-5 space-y-3"
        data-testid={`metric-${mainMetric.key}`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs sm:text-sm font-medium text-slate-600">
            {mDef?.label[locale] ?? (ru ? 'Средний балл' : 'Mean score')}
          </p>
          <p className="text-xs text-slate-500">
            {ru ? `Шкала от ${mainMetric.min} до ${mainMetric.max}` : `Scale from ${mainMetric.min} to ${mainMetric.max}`}
          </p>
        </div>

        <p className="text-4xl font-extrabold text-[#1B3B2B] tracking-tight">
          {display}
          <span className="text-base font-medium text-slate-500">
            {' '}
            {ru ? `из ${mainMetric.max}` : `of ${mainMetric.max}`}
          </span>
        </p>

        <div className="space-y-1.5 pt-1">
          <div
            className="h-2.5 w-full rounded-full bg-white border border-slate-200 overflow-hidden"
            role="progressbar"
            aria-valuemin={mainMetric.min}
            aria-valuemax={mainMetric.max}
            aria-valuenow={mainMetric.value}
            aria-label={mDef?.label[locale] ?? (ru ? 'Средний балл' : 'Mean score')}
          >
            <div className="h-full rounded-full bg-[#1B3B2B]" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex justify-between gap-2 text-[11px] text-slate-600">
            <span>{mainMetric.min} — {lowLabel}</span>
            <span className="text-right">{mainMetric.max} — {highLabel}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
