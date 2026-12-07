'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  MessageSquare,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { Link } from '@/i18n/routing';
import { getCurrentPortalUtm } from '@/lib/analytics';
import { buildPortalToBotUrl } from '@/lib/analytics/attribution';
import { calculateFssScore } from '@/lib/tools/fss/engine';
import { trackToolFssEvent } from '@/lib/tools/fss/analytics';
import {
  deleteToolFssResult,
  getToolFssHistory,
  getToolFssResultById,
  saveToolFssResult,
} from '@/actions/tool-fss';
import type {
  ToolFssCalculationResult,
  ToolFssLocale,
  ToolFssQuestionnaireDefinition,
  ToolFssSavedSummary,
} from '@/lib/tools/fss/types';

interface FatigueAssessmentToolProps {
  locale: ToolFssLocale;
  definition: ToolFssQuestionnaireDefinition;
}

export default function FatigueAssessmentTool({
  locale,
  definition,
}: FatigueAssessmentToolProps) {
  const isRu = locale === 'ru';
  const items = definition.items[locale];
  const scaleValues = [1, 2, 3, 4, 5, 6, 7] as const;

  const [answers, setAnswers] = useState<Array<number | null>>(() =>
    Array.from({ length: definition.itemCount }, () => null)
  );
  const [hasStarted, setHasStarted] = useState(false);
  const [result, setResult] = useState<ToolFssCalculationResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [missingIndices, setMissingIndices] = useState<number[]>([]);

  // Auth & saved history state (TOOL-FSS.2)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [history, setHistory] = useState<ToolFssSavedSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reopenedItem, setReopenedItem] = useState<ToolFssSavedSummary | null>(null);

  // UX-003 compatibility isolated consent modal (TOOL-FSS.4)
  const [assistantModalOpen, setAssistantModalOpen] = useState(false);
  const [assistantConsent, setAssistantConsent] = useState(false);
  const [assistantDecision, setAssistantDecision] = useState<'none' | 'consented_synthetic' | 'without_context'>('none');

  const viewTrackedRef = useRef(false);

  // Track page view once (strictly anonymized — zero scores/answers)
  useEffect(() => {
    if (viewTrackedRef.current) return;
    viewTrackedRef.current = true;
    trackToolFssEvent('tool_fss_view', {
      questionnaireVersion: definition.version,
      isSynthetic: definition.isSynthetic,
      locale,
    });
  }, [definition.version, definition.isSynthetic, locale]);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await getToolFssHistory(locale);
      if (res.success) {
        setHistory(res.items);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (cancelled) return;
        const authed = Boolean(user);
        setIsAuthenticated(authed);
        setAuthChecked(true);
        if (authed) {
          await loadHistory();
        }
      } catch {
        if (!cancelled) {
          setIsAuthenticated(false);
          setAuthChecked(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadHistory]);

  const answeredCount = answers.filter((v) => v !== null).length;
  const progressPct = Math.round((answeredCount / definition.itemCount) * 100);

  const handleSelectAnswer = (itemIndex: number, value: number) => {
    if (!hasStarted) {
      setHasStarted(true);
      trackToolFssEvent('tool_fss_start', {
        questionnaireVersion: definition.version,
        isSynthetic: definition.isSynthetic,
        locale,
      });
    }
    setAnswers((prev) => {
      const next = [...prev];
      next[itemIndex] = value;
      return next;
    });
    setMissingIndices((prev) => prev.filter((idx) => idx !== itemIndex));
    setValidationError(null);
    if (result) {
      // Allow editing answers cleanly before re-calculating
      setResult(null);
      setSaveFeedback(null);
    }
  };

  const handleCalculate = () => {
    const calc = calculateFssScore(answers, definition.version);
    if (!calc.ok) {
      setMissingIndices(calc.missingIndices);
      setValidationError(
        isRu
          ? `Пожалуйста, ответьте на все 9 утверждений (не заполнено: ${calc.missingIndices.map((i) => i + 1).join(', ')}).`
          : `Please answer all 9 statements (missing: ${calc.missingIndices.map((i) => i + 1).join(', ')}).`
      );
      return;
    }

    setMissingIndices([]);
    setValidationError(null);
    setResult(calc.result);
    setSaveFeedback(null);
    trackToolFssEvent('tool_fss_complete', {
      questionnaireVersion: definition.version,
      isSynthetic: definition.isSynthetic,
      locale,
    });
  };

  const handleRestart = () => {
    setAnswers(Array.from({ length: definition.itemCount }, () => null));
    setHasStarted(false);
    setResult(null);
    setValidationError(null);
    setMissingIndices([]);
    setSaveFeedback(null);
    setAssistantDecision('none');
    setAssistantConsent(false);
  };

  const handleVoluntarySave = async () => {
    if (!result || saving) return;
    setSaving(true);
    setSaveFeedback(null);
    try {
      const res = await saveToolFssResult({
        answers,
        locale,
        version: definition.version,
      });
      if (!res.success) {
        setSaveFeedback({ type: 'err', text: res.error });
        return;
      }
      trackToolFssEvent('tool_fss_save', {
        questionnaireVersion: definition.version,
        isSynthetic: definition.isSynthetic,
        locale,
      });
      setSaveFeedback({
        type: 'ok',
        text: isRu
          ? 'Синтетический результат сохранён в историю (индивидуальные ответы не сохраняются).'
          : 'Synthetic result saved to your history (individual answers are not stored).',
      });
      await loadHistory();
    } catch {
      setSaveFeedback({
        type: 'err',
        text: isRu ? 'Ошибка при сохранении результата.' : 'An error occurred while saving.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReopenSaved = async (id: string) => {
    const res = await getToolFssResultById(id, locale);
    if (res.success) {
      setReopenedItem(res.item);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const res = await deleteToolFssResult(id, locale);
      if (res.success) {
        setHistory((prev) => prev.filter((item) => item.id !== id));
        if (reopenedItem?.id === id) setReopenedItem(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleOpenAssistantHandoff = () => {
    trackToolFssEvent('tool_fss_assistant_click', {
      questionnaireVersion: definition.version,
      isSynthetic: definition.isSynthetic,
      locale,
    });
    setAssistantDecision('none');
    setAssistantConsent(false);
    setAssistantModalOpen(true);
  };

  const telegramUrl = buildPortalToBotUrl('portal', getCurrentPortalUtm());

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-slate-900 py-8 px-4 sm:px-6 overflow-x-hidden">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Mandatory Synthetic Test Warning Banner (Section 4) */}
        <div
          role="alert"
          className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 sm:p-5 flex items-start gap-3 shadow-sm"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 text-xs sm:text-sm text-amber-950">
            <p className="font-bold">{definition.banner[locale]}</p>
            <p className="text-amber-900/90">
              {isRu
                ? `Версия опросника: ${definition.version} · Статус: SYNTHETIC TEST ONLY · Закрытый Preview.`
                : `Questionnaire version: ${definition.version} · Status: SYNTHETIC TEST ONLY · Closed Preview.`}
            </p>
          </div>
        </div>

        {/* Header */}
        <header className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide px-3 py-1 rounded-full bg-emerald-50 text-[#1B3B2B] border border-emerald-200">
              TOOL-FSS · {definition.version}
            </span>
            <Link
              href={isRu ? '/en/tools/fatigue' : '/ru/tools/fatigue'}
              className="text-xs font-semibold text-[#1B3B2B] hover:underline"
            >
              {isRu ? 'Switch to EN' : 'Переключить на RU'}
            </Link>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {isRu ? 'Оценка субъективного уровня усталости (тестовая версия)' : 'Subjective Fatigue Assessment (Test Version)'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isRu
              ? 'Выберите целое значение от 1 до 7 для каждого из 9 синтетических тестовых утверждений. Итоговый балл рассчитывается как среднее арифметическое (сумма / 9). Клинические пороги и категории не отображаются до научного согласования.'
              : 'Select an integer value from 1 to 7 for each of the 9 synthetic test statements. The final score is calculated as the arithmetic mean (sum / 9). Clinical thresholds and categories are omitted until scientific approval.'}
          </p>

          {/* Progress indicator */}
          <div className="pt-2 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>{isRu ? 'Прогресс заполнения' : 'Completion progress'}</span>
              <span>
                {answeredCount} / {definition.itemCount} ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1B3B2B] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </header>

        {/* Questionnaire Form (9 synthetic items, 1..7 scale) */}
        <section className="space-y-4" aria-label={isRu ? 'Синтетический опросник' : 'Synthetic questionnaire'}>
          {items.map((item) => {
            const selected = answers[item.index];
            const isMissing = missingIndices.includes(item.index);
            return (
              <fieldset
                key={item.code}
                className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-sm transition-colors ${
                  isMissing ? 'border-red-400 ring-1 ring-red-300' : 'border-slate-200'
                }`}
              >
                <legend className="sr-only">
                  {isRu ? `Утверждение ${item.index + 1}` : `Statement ${item.index + 1}`}
                </legend>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <p className="text-sm sm:text-base font-medium text-slate-900 leading-snug">
                    <span className="font-bold text-[#1B3B2B] mr-1.5">{item.index + 1}.</span>
                    {item.text}
                  </p>
                  {selected !== null && (
                    <span className="shrink-0 text-xs font-bold px-2 py-0.5 rounded-lg bg-emerald-50 text-[#1B3B2B] border border-emerald-200">
                      {selected} / 7
                    </span>
                  )}
                </div>

                <div
                  role="radiogroup"
                  aria-label={isRu ? `Шкала 1–7 для утверждения ${item.index + 1}` : `Scale 1–7 for statement ${item.index + 1}`}
                  className="grid grid-cols-7 gap-1.5 sm:gap-2"
                >
                  {scaleValues.map((val) => {
                    const checked = selected === val;
                    return (
                      <label
                        key={val}
                        className={`relative flex items-center justify-center h-11 sm:h-12 rounded-xl border text-sm sm:text-base font-bold cursor-pointer select-none transition-all focus-within:ring-2 focus-within:ring-[#1B3B2B] ${
                          checked
                            ? 'bg-[#1B3B2B] text-white border-[#1B3B2B] shadow-sm'
                            : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-[#1B3B2B]/50 hover:bg-emerald-50/40'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`fss_item_${item.index}`}
                          value={val}
                          checked={checked}
                          onChange={() => handleSelectAnswer(item.index, val)}
                          className="sr-only"
                        />
                        {val}
                      </label>
                    );
                  })}
                </div>

                <div className="flex justify-between text-[11px] text-slate-500 mt-1.5 px-0.5">
                  <span>{definition.scaleLabels[locale].minLabel}</span>
                  <span>{definition.scaleLabels[locale].maxLabel}</span>
                </div>
              </fieldset>
            );
          })}
        </section>

        {/* Validation Error */}
        {validationError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 font-medium"
          >
            {validationError}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={handleCalculate}
            className="flex-1 py-3.5 px-6 rounded-2xl bg-[#1B3B2B] hover:bg-[#132B1F] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <span>{isRu ? 'Рассчитать результат' : 'Calculate Result'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRestart}
            className="py-3.5 px-5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isRu ? 'Начать заново' : 'Start over'}</span>
          </button>
        </div>

        {/* Result Card (Neutral — NO clinical categories or risk color zones) */}
        {result && (
          <section
            aria-live="polite"
            className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {isRu ? 'Итоговый синтетический балл' : 'Synthetic Test Score'}
                </p>
                <div className="flex items-baseline gap-3 mt-1">
                  <span data-testid="fss-mean-score" className="text-4xl font-extrabold text-[#1B3B2B]">
                    {result.formattedMean}
                  </span>
                  <span className="text-sm text-slate-500">
                    / 7.00 ({isRu ? 'сумма' : 'sum'}: {result.sum} / 63)
                  </span>
                </div>
              </div>
              <span className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 border border-slate-200">
                {result.version}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
              {isRu
                ? 'Клиническая интерпретация, пороговые значения и категории усталости намеренно не выводятся до научного и лицензионного согласования (TOOL-FSS.6). Результат можно использовать без сохранения.'
                : 'Clinical interpretation, thresholds, and fatigue categories are intentionally omitted until scientific and licensing approval (TOOL-FSS.6). You can view this result without saving it.'}
            </p>

            {/* Voluntary Save / Auth CTA (TOOL-FSS.2) */}
            <div className="flex flex-col sm:flex-row gap-3">
              {authChecked && isAuthenticated ? (
                <button
                  type="button"
                  onClick={handleVoluntarySave}
                  disabled={saving}
                  className="flex-1 py-3 px-5 rounded-2xl bg-[#1B3B2B] hover:bg-[#132B1F] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {saving
                      ? isRu ? 'Сохранение...' : 'Saving...'
                      : isRu ? 'Сохранить результат' : 'Save Result'}
                  </span>
                </button>
              ) : (
                <Link
                  href="/login"
                  className="flex-1 py-3 px-5 rounded-2xl bg-[#1B3B2B] hover:bg-[#132B1F] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  <span>{isRu ? 'Войти, чтобы сохранить результат' : 'Sign in to save result'}</span>
                </Link>
              )}

              <button
                type="button"
                onClick={handleOpenAssistantHandoff}
                className="flex-1 py-3 px-5 rounded-2xl border border-[#1B3B2B] text-[#1B3B2B] hover:bg-emerald-50 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{isRu ? 'Обсудить с ассистентом' : 'Discuss with Assistant'}</span>
              </button>
            </div>

            {saveFeedback && (
              <div
                className={`rounded-2xl p-3.5 text-xs sm:text-sm font-medium flex items-center gap-2 ${
                  saveFeedback.type === 'ok'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border border-red-200 text-red-900'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{saveFeedback.text}</span>
              </div>
            )}

            {/* Telegram CTA (DEV-001 UTM preserved, ZERO score/answers in URL) */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>{isRu ? 'Дневник образа жизни в Telegram-боте:' : 'Lifestyle diary in Telegram bot:'}</span>
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackToolFssEvent('tool_fss_telegram_click', {
                    questionnaireVersion: definition.version,
                    isSynthetic: definition.isSynthetic,
                    locale,
                  })
                }
                className="inline-flex items-center gap-1.5 font-semibold text-[#1B3B2B] hover:underline"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isRu ? 'Перейти в @vireyou_bot' : 'Open @vireyou_bot'}</span>
              </a>
            </div>
          </section>
        )}

        {/* Saved History Section (Authenticated users only — TOOL-FSS.2) */}
        {authChecked && isAuthenticated && (
          <section className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#1B3B2B]" />
                <span>{isRu ? 'История сохранённых синтетических результатов' : 'Saved Synthetic Results History'}</span>
              </h2>
              <span className="text-xs text-slate-500">{history.length}</span>
            </div>

            {historyLoading ? (
              <p className="text-xs text-slate-500">{isRu ? 'Загрузка истории...' : 'Loading history...'}</p>
            ) : history.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-500">
                {isRu ? 'Сохранённых результатов пока нет.' : 'No saved results yet.'}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {history.map((item) => (
                  <li key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">
                          {item.formattedMean} / 7.00
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                          {item.questionnaireVersion}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {new Date(item.createdAt).toLocaleString(isRu ? 'ru-RU' : 'en-US')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReopenSaved(item.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isRu ? 'Открыть' : 'Open'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDeleteSaved(item.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-200 hover:bg-red-50 text-xs font-semibold text-red-700 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isRu ? 'Удалить' : 'Delete'}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Re-opened Saved Result Details */}
            {reopenedItem && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#1B3B2B]">
                    {isRu ? 'Сохранённая запись' : 'Saved Record'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReopenedItem(null)}
                    aria-label={isRu ? 'Закрыть' : 'Close'}
                    className="text-slate-500 hover:text-slate-900"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-slate-800">
                  {isRu ? 'Средний балл' : 'Average score'}: <strong>{reopenedItem.formattedMean}</strong>
                  {reopenedItem.sum !== null ? ` (${isRu ? 'сумма' : 'sum'}: ${reopenedItem.sum} / 63)` : ''}
                </p>
                <p className="text-xs text-slate-600">
                  {isRu ? 'Версия' : 'Version'}: {reopenedItem.questionnaireVersion} · {isRu ? 'Дата' : 'Date'}:{' '}
                  {new Date(reopenedItem.createdAt).toLocaleString(isRu ? 'ru-RU' : 'en-US')}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isRu
                    ? 'Индивидуальные ответы по пунктам не сохраняются (минимизация данных). Синтетический результат не является медицинской оценкой.'
                    : 'Individual item answers are not stored (data minimization). Synthetic result is not a medical assessment.'}
                </p>
              </div>
            )}
          </section>
        )}
      </div>

      {/* TOOL-FSS.4 / FSS-R05: Test Demonstration Consent Modal (UX-003 not connected, no LLM use) */}
      {assistantModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4 border border-slate-200">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-block text-[11px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
                  {isRu ? 'Тестовая демонстрация' : 'Test Demonstration'}
                </span>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#1B3B2B] shrink-0" />
                  <h3 className="text-base font-bold text-slate-900">
                    {isRu ? 'Демонстрация окна согласия (без UX-003)' : 'Consent Dialog Demo (UX-003 Not Connected)'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAssistantModalOpen(false)}
                aria-label={isRu ? 'Закрыть' : 'Close'}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {assistantDecision === 'none' ? (
              <>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isRu
                    ? 'Это тестовая демонстрация интерфейса согласия. Фактическая интеграция с ИИ-ассистентом UX-003 не подключена, никакие данные в LLM не отправляются. До научного и лицензионного согласования (TOOL-FSS.6) синтетический балл не используется для медицинских рекомендаций.'
                    : 'This is a test demonstration of the consent UI. Actual UX-003 AI Assistant integration is NOT connected and no data is sent to any LLM. Until scientific and licensing approval (TOOL-FSS.6), the synthetic score is never used for medical recommendations.'}
                </p>
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 cursor-pointer text-xs sm:text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={assistantConsent}
                    onChange={(e) => setAssistantConsent(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#1B3B2B]"
                  />
                  <span>
                    {isRu
                      ? 'Я понимаю, что результат синтетический, и даю согласие на его обезличенную передачу только для тестового сценария.'
                      : 'I understand this result is synthetic and consent to anonymized sharing strictly for testing.'}
                  </span>
                </label>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={!assistantConsent}
                    onClick={() => setAssistantDecision('consented_synthetic')}
                    className="w-full py-3 rounded-2xl bg-[#1B3B2B] hover:bg-[#132B1F] disabled:opacity-40 text-white font-bold text-sm"
                  >
                    {isRu ? 'Подтвердить тестовую передачу' : 'Confirm Test Context Handoff'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssistantDecision('without_context')}
                    className="w-full py-2.5 rounded-2xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold text-xs sm:text-sm"
                  >
                    {isRu ? 'Продолжить без передачи результата' : 'Continue without sharing result'}
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm text-slate-700">
                <p className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 font-medium">
                  {assistantDecision === 'consented_synthetic'
                    ? isRu
                      ? 'Изолированный тестовый сценарий TOOL-FSS.4: согласие зафиксировано, однако передача синтетического балла в LLM заблокирована политикой TOOL-FSS.6 до научного утверждения. Интеграция с UX-003 подключается после слияния ветки UX-003.'
                      : 'Isolated TOOL-FSS.4 test scenario: consent recorded, while synthetic score injection into LLM remains blocked by TOOL-FSS.6 policy until scientific approval. Full UX-003 handoff activates once UX-003 merges.'
                    : isRu
                      ? 'Выбран свободный диалог без передачи результата (0 параметров TOOL-FSS передано).'
                      : 'Free conversation selected without sharing result (0 TOOL-FSS parameters transmitted).'}
                </p>
                <button
                  type="button"
                  onClick={() => setAssistantModalOpen(false)}
                  className="w-full py-2.5 rounded-2xl bg-[#1B3B2B] text-white font-semibold text-sm"
                >
                  {isRu ? 'Понятно' : 'Got it'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

