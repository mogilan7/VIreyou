import type { PreventiveContextSummary } from '@/lib/free-tools/preventive';
import { formatToolNumber } from '@/lib/free-tools/summary';
import type {
  FreeToolDefinition,
  SavedToolResultSummary,
  ToolLocale,
  ToolScoreResult,
} from '@/lib/free-tools/types';

/**
 * DEV-TOOLS-004.9 — Level 2 collapsible detailed result for a healthcare professional.
 * Keeps technical/scientific details accessible without overloading the primary consumer view.
 */
export default function DoctorDetailedResultCard({
  def,
  result,
  locale,
  measuredAtIso,
  preventiveSummary,
  doctorNote,
  history,
}: {
  def: FreeToolDefinition;
  result: ToolScoreResult;
  locale: ToolLocale;
  measuredAtIso?: string;
  preventiveSummary?: PreventiveContextSummary | null;
  doctorNote?: string;
  history: SavedToolResultSummary[];
}) {
  const ru = locale === 'ru';
  const ad = def.adaptations[locale];

  return (
    <details
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 text-sm text-slate-700 print:open"
      data-testid="doctor-detailed-result"
    >
      <summary className="cursor-pointer font-bold text-slate-900 text-base hover:text-[#1B3B2B] select-none flex items-center justify-between gap-2">
        <span>{ru ? 'Подробный результат для врача' : 'Detailed result for your doctor'}</span>
        <span className="text-xs font-normal text-slate-500">
          {ru ? 'Развернуть' : 'Expand'}
        </span>
      </summary>

      <div className="mt-4 pt-4 border-t border-slate-100 space-y-5 text-xs sm:text-sm">
        {/* 1. Total & Mean metrics */}
        <div className="space-y-2">
          <h4 className="font-bold text-slate-900">
            {ru ? 'Количественные показатели' : 'Quantitative scores'}
          </h4>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {result.metrics.map((m) => {
              const mDef = def.scoring.metrics.find((x) => x.key === m.key);
              const decimals = mDef?.decimals ?? 0;
              return (
                <div key={m.key} className="rounded-xl bg-brand-bg border border-slate-200 p-3">
                  <dt className="text-xs text-slate-500">{mDef?.label[locale] ?? m.key}</dt>
                  <dd className="text-lg font-bold text-slate-900 mt-0.5">
                    {formatToolNumber(m.value, decimals, locale)}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({m.min}–{m.max})
                    </span>
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>

        {/* 2. Methodology, date, and recall period */}
        <div className="space-y-2">
          <h4 className="font-bold text-slate-900">
            {ru ? 'Методика и период оценки' : 'Methodology and recall period'}
          </h4>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Методика' : 'Instrument'}</dt>
              <dd>{ad.title}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Версия и адаптация' : 'Version & adaptation'}</dt>
              <dd>{def.instrumentVersion} ({ad.languageVersion})</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Дата и время оценки' : 'Assessment date'}</dt>
              <dd>
                {measuredAtIso
                  ? new Date(measuredAtIso).toLocaleString(ru ? 'ru-RU' : 'en-US')
                  : new Date().toLocaleString(ru ? 'ru-RU' : 'en-US')}
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Период оценки' : 'Recall period'}</dt>
              <dd>{ad.recallPeriod}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Авторство' : 'Authors'}</dt>
              <dd>{ad.authors}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900">{ru ? 'Лицензия' : 'License'}</dt>
              <dd>{ad.licenseReference}</dd>
            </div>
          </dl>
        </div>

        {/* 3. Voluntary additional observations */}
        {(preventiveSummary && preventiveSummary.answeredCount > 0) || (doctorNote && doctorNote.trim().length > 0) ? (
          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900">
              {ru ? 'Дополнительные наблюдения (заполнено добровольно)' : 'Additional observations (voluntary)'}
            </h4>
            {preventiveSummary && preventiveSummary.answeredCount > 0 && (
              <p className="text-xs text-slate-700 leading-relaxed">{preventiveSummary.summaryText}</p>
            )}
            {doctorNote && doctorNote.trim().length > 0 && (
              <p className="text-xs text-slate-700 rounded-xl bg-brand-bg border border-slate-200 p-2.5">
                <span className="font-semibold">{ru ? 'Заметка пользователя:' : 'User note:'}</span>{' '}
                {doctorNote.trim()}
              </p>
            )}
          </div>
        ) : null}

        {/* 4. Measurement history */}
        {history.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900">
              {ru ? 'История сохранённых измерений' : 'Saved measurement history'}
            </h4>
            <ul className="divide-y divide-slate-100 text-xs">
              {history.map((h) => (
                <li key={h.id} className="py-1.5 flex flex-wrap justify-between gap-2">
                  <span>{new Date(h.createdAt).toLocaleString(ru ? 'ru-RU' : 'en-US')}</span>
                  <span className="font-medium text-slate-900">
                    {h.metrics
                      .map((m) => {
                        const mDef = def.scoring.metrics.find((x) => x.key === m.key);
                        return `${mDef?.label[locale] ?? m.key}: ${formatToolNumber(m.value, mDef?.decimals ?? 0, locale)}`;
                      })
                      .join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 5. Scientific references */}
        {ad.references.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="font-bold text-slate-900">
              {ru ? 'Научные источники' : 'Scientific references'}
            </h4>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600">
              {ad.references.map((ref) => (
                <li key={ref.citation}>
                  {ref.citation}{' '}
                  {ref.doi && (
                    <a
                      href={`https://doi.org/${ref.doi}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline text-brand-forest"
                    >
                      DOI: {ref.doi}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 6. Interpretation limitations */}
        <div className="space-y-1.5">
          <h4 className="font-bold text-slate-900">
            {ru ? 'Ограничения интерпретации' : 'Limitations of interpretation'}
          </h4>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600">
            {ad.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <p className="text-[11px] text-slate-500 pt-1">{ad.copyrightNotice}</p>
        </div>
      </div>
    </details>
  );
}
