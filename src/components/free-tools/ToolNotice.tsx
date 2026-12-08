import type { FreeToolDefinition, ToolLocale } from '@/lib/free-tools/types';

export const FREE_TOOLS_NOTICE_TEXT: Record<ToolLocale, string[]> = {
  ru: [
    'Инструмент предоставляется бесплатно для ознакомительных и научно-образовательных целей, а также самостоятельного наблюдения за состоянием здоровья.',
    'Результаты не являются медицинским диагнозом и не заменяют консультацию врача.',
  ],
  en: [
    'This tool is provided free of charge for informational and scientific-educational purposes, and for self-monitoring of health.',
    'Results are not a medical diagnosis and do not replace a consultation with a doctor.',
  ],
};

/**
 * DEV-TOOLS-001 — Universal information notice (owner-approved text) + instrument metadata.
 * Server-renderable (no client hooks).
 */
export default function ToolNotice({ def, locale }: { def: FreeToolDefinition; locale: ToolLocale }) {
  const ad = def.adaptations[locale];
  const ru = locale === 'ru';
  const text = FREE_TOOLS_NOTICE_TEXT[locale];

  return (
    <aside
      aria-label={ru ? 'Информация об инструменте' : 'Tool information'}
      className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 text-sm text-slate-700 print:hidden"
      data-testid="tool-notice"
    >
      {def.isSynthetic && (
        <p
          role="alert"
          data-testid="tool-synthetic-warning"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 font-semibold text-amber-900"
        >
          {ru
            ? 'Синтетический тест без медицинской валидности. Это не официальная шкала FSS-9 и не используется для оценки здоровья.'
            : 'Synthetic test with no medical validity. This is not the official FSS-9 scale and must not be used to assess health.'}
        </p>
      )}

      <div className="space-y-2 leading-relaxed">
        {text.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
        <div>
          <dt className="font-semibold text-slate-900">{ru ? 'Методика' : 'Instrument'}</dt>
          <dd>{ad.title}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">{ru ? 'Авторство' : 'Authors'}</dt>
          <dd>{ad.authors}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">{ru ? 'Версия методики' : 'Instrument version'}</dt>
          <dd>{def.instrumentVersion}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">{ru ? 'Версия языковой адаптации' : 'Language adaptation version'}</dt>
          <dd>{ad.languageVersion}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">{ru ? 'Период оценки' : 'Recall period'}</dt>
          <dd>{ad.recallPeriod}</dd>
        </div>
        <div>
          <dt className="font-semibold text-slate-900">{ru ? 'Целевая группа' : 'Target population'}</dt>
          <dd>{ad.targetPopulation}</dd>
        </div>
      </dl>

      <div className="text-xs sm:text-sm space-y-1">
        <p className="font-semibold text-slate-900">{ru ? 'Научные источники' : 'Scientific sources'}</p>
        {ad.references.length === 0 ? (
          <p>{ru ? 'Нет (синтетический материал).' : 'None (synthetic material).'}</p>
        ) : (
          <ul className="list-disc pl-5 space-y-1">
            {ad.references.map((r) => (
              <li key={r.citation}>
                {r.citation}
                {r.doi ? (
                  <>
                    {' '}
                    DOI:{' '}
                    <a
                      className="underline"
                      href={`https://doi.org/${encodeURIComponent(r.doi).replace(/%2F/gi, '/')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {r.doi}
                    </a>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="text-xs sm:text-sm space-y-1">
        <p className="font-semibold text-slate-900">{ru ? 'Ограничения применения' : 'Limitations'}</p>
        <ul className="list-disc pl-5 space-y-1">
          {ad.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>

      <div className="text-xs text-slate-500 space-y-1">
        <p>{ad.copyrightNotice}</p>
        <p>
          {ru ? 'Лицензионные условия: ' : 'License terms: '}
          {ad.licenseReference}
        </p>
      </div>
    </aside>
  );
}

