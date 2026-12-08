import { formatToolNumber } from '@/lib/free-tools/summary';
import type { FreeToolDefinition, ToolLocale, ToolScoreResult } from '@/lib/free-tools/types';

/** DEV-TOOLS-003.1 (R01, R04) — Quantitative result with visual scale bar & localized decimals (4,11 / 4.11). */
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
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4"
      data-testid="quantitative-result"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {ru ? 'Результаты вашей самооценки' : 'Your self-assessment results'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {ad.title} · {ad.recallPeriod}
            {measuredAtIso ? ` · ${new Date(measuredAtIso).toLocaleDateString(ru ? 'ru-RU' : 'en-US')}` : ''}
          </p>
        </div>
        <span className="text-xs text-slate-500">
          {def.instrumentVersion} · {ad.languageVersion}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {result.metrics.map((m) => {
          const mDef = def.scoring.metrics.find((x) => x.key === m.key);
          const decimals = mDef?.decimals ?? 0;
          const display = formatToolNumber(m.value, decimals, locale);
          const span = Math.max(1, m.max - m.min);
          const pct = Math.min(100, Math.max(0, Math.round(((m.value - m.min) / span) * 100)));
          return (
            <div
              key={m.key}
              className="rounded-2xl border border-slate-200 bg-brand-bg p-4 space-y-2"
              data-testid={`metric-${m.key}`}
            >
              <p className="text-xs font-medium text-slate-600">{mDef?.label[locale] ?? m.key}</p>
              <p className="text-3xl font-extrabold text-[#1B3B2B]">
                {display}
                <span className="text-sm font-medium text-slate-500">
                  {' '}
                  / {m.max}
                </span>
              </p>
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-white border border-slate-200 overflow-hidden">
                  <div className="h-full rounded-full bg-[#1B3B2B]" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500">
                  <span>{m.min}</span>
                  <span>{m.max}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
