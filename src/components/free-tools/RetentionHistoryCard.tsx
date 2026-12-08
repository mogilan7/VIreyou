'use client';

import { useEffect, useRef } from 'react';
import { trackFreeToolsEvent } from '@/lib/free-tools/analytics';
import type { HistorySeries } from '@/lib/free-tools/history';
import type { FreeToolDefinition, SavedToolResultSummary, ToolLocale } from '@/lib/free-tools/types';
import HistoryChart from './HistoryChart';
import CalendarReminderCard from './CalendarReminderCard';

/**
 * DEV-TOOLS-003.1 (R06, R10, R12) — Personal Health Tracking & Retention block.
 * - Unregistered / non-persisting: shows clearly labeled "Пример графика динамики" + free registration CTA.
 * - Authenticated & persisting: shows only real saved measurements (never fictional data).
 * - Includes local .ics calendar reminder scheduler (works without registration).
 */
export default function RetentionHistoryCard({
  def,
  locale,
  canPersist,
  isAuthenticated,
  hasCurrentResult,
  onStartAuthSave,
  history,
  historySeries,
  demoSeries,
  onDelete,
}: {
  def: FreeToolDefinition;
  locale: ToolLocale;
  canPersist: boolean;
  isAuthenticated: boolean;
  hasCurrentResult?: boolean;
  onStartAuthSave?: () => void;
  history: SavedToolResultSummary[];
  historySeries: HistorySeries[];
  demoSeries: HistorySeries[];
  onDelete: (id: string) => void;
}) {
  const ru = locale === 'ru';
  const promptTracked = useRef(false);

  const showRetentionPrompt = !(canPersist && isAuthenticated);

  useEffect(() => {
    if (showRetentionPrompt && !promptTracked.current) {
      promptTracked.current = true;
      trackFreeToolsEvent('save_prompt_view', {
        toolId: def.toolId,
        instrumentVersion: def.instrumentVersion,
        isSynthetic: def.isSynthetic,
        locale,
      });
    }
  }, [showRetentionPrompt, def.toolId, def.instrumentVersion, def.isSynthetic, locale]);

  const onCtaClick = () => {
    trackFreeToolsEvent('save_cta_click', {
      toolId: def.toolId,
      instrumentVersion: def.instrumentVersion,
      isSynthetic: def.isSynthetic,
      locale,
    });
  };

  return (
    <section
      className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-4 print:hidden"
      data-testid="tool-history"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-bold text-slate-900">
          {showRetentionPrompt
            ? ru ? 'Наблюдайте за своим самочувствием' : 'Track your wellbeing over time'
            : ru ? 'История измерений' : 'Measurement history'}
        </h3>
        {showRetentionPrompt && (
          <p className="text-sm text-slate-600">
            {ru
              ? 'Сохраняйте результаты в личном кабинете, чтобы видеть изменения при повторных прохождениях и готовиться к разговору с врачом. Это бесплатно.'
              : 'Save your results in your personal account to track changes across repeat checks and prepare for a doctor visit. Always free.'}
          </p>
        )}
      </div>

      {!showRetentionPrompt ? (
        history.length === 0 ? (
          <p className="text-sm text-slate-600" data-testid="history-empty-real">
            {ru
              ? 'У вас пока нет сохранённых измерений по этой методике. Сохраните текущий результат, чтобы начать личную историю.'
              : 'You have no saved measurements for this instrument yet. Save your current result to start your personal history.'}
          </p>
        ) : (
          <>
            {history.length === 1 && (
              <p className="text-xs text-slate-600">
                {ru
                  ? 'Зафиксирована начальная точка. После второго измерения на графике появится динамика.'
                  : 'Initial baseline recorded. A trend line will appear after your second measurement.'}
              </p>
            )}
            <HistoryChart def={def} locale={locale} series={historySeries} />
            <ul className="divide-y divide-slate-100 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex items-center justify-between py-2 gap-3">
                  <span>
                    {new Date(h.createdAt).toLocaleString(ru ? 'ru-RU' : 'en-US')} ·{' '}
                    {h.metrics.map((m) => `${m.key}: ${m.display}`).join(', ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDelete(h.id)}
                    className="min-h-[44px] px-3 text-red-700 underline text-xs"
                  >
                    {ru ? 'Удалить' : 'Delete'}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )
      ) : (
        <div className="space-y-4">
          {demoSeries.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 text-amber-900 p-2.5">
                {ru
                  ? 'Пример графика динамики (демонстрационный шаблон — не ваши персональные данные).'
                  : 'Example trend chart (demonstration sample — not your personal data).'}
              </p>
              <HistoryChart def={def} locale={locale} series={demoSeries} />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {hasCurrentResult && onStartAuthSave ? (
              <button
                type="button"
                onClick={() => {
                  onCtaClick();
                  onStartAuthSave();
                }}
                data-testid="retention-save-cta"
                className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold inline-flex items-center"
              >
                {ru ? 'Сохранить мой результат бесплатно' : 'Save my result for free'}
              </button>
            ) : (
              <a
                href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/tools/${def.slug}`)}`}
                onClick={onCtaClick}
                data-testid="retention-save-cta"
                className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold inline-flex items-center"
              >
                {ru ? 'Войти и сохранять результаты бесплатно' : 'Sign in to save results for free'}
              </a>
            )}
            <a
              href={`/${locale}/login?next=${encodeURIComponent(`/${locale}/tools/${def.slug}`)}`}
              onClick={onCtaClick}
              className="text-xs font-semibold text-brand-forest underline min-h-[44px] inline-flex items-center"
            >
              {ru ? 'Уже есть аккаунт? Войти' : 'Already have an account? Sign in'}
            </a>
          </div>
        </div>
      )}

      <CalendarReminderCard
        toolId={def.toolId}
        instrumentVersion={def.instrumentVersion}
        isSynthetic={def.isSynthetic}
        locale={locale}
      />
    </section>
  );
}

