'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scoreTool } from '@/lib/free-tools/scoring';
import { buildDemoSeries, groupHistorySeries } from '@/lib/free-tools/history';
import { trackFreeToolsEvent } from '@/lib/free-tools/analytics';
import { deleteFreeToolResult, getFreeToolHistory, saveFreeToolResult } from '@/actions/free-tools';
import type { GateMode } from '@/lib/free-tools/publication-gate';
import type { FreeToolDefinition, SavedToolResultSummary, ToolLocale, ToolScoreResult } from '@/lib/free-tools/types';
import QuantitativeResultCard from './QuantitativeResultCard';
import ScientificInterpretationCard from './ScientificInterpretationCard';
import NextStepsCard from './NextStepsCard';
import { AnswerSummaryCard, NextStepsCombinedCard } from './PracticalGuidanceCard';
import PreventiveContextCard from './PreventiveContextCard';
import RetentionHistoryCard from './RetentionHistoryCard';
import DoctorDetailedResultCard from './DoctorDetailedResultCard';
import type { PreventiveContextSummary } from '@/lib/free-tools/preventive';
import { buildAnswerProfile } from '@/lib/free-tools/summary';
import {
  clearPendingToolDraft,
  createDraftNonce,
  readPendingToolDraft,
  savePendingToolDraft,
} from '@/lib/free-tools/pending-save';
import {
  resolveNextSteps,
  resolveScientificInterpretation,
} from '@/lib/free-tools/report';

type Step = 'intro' | 'questions' | 'result';

const T = {
  ru: {
    start: 'Начать',
    instructions: 'Инструкция',
    question: 'Утверждение',
    of: 'из',
    back: 'Назад',
    next: 'Далее',
    finish: 'Показать результат',
    pickOne: 'Выберите вариант ответа, чтобы продолжить.',
    result: 'Результат',
    noInterp: 'Интерпретация, пороговые значения и категории не применяются.',
    repeat: 'Пройти заново',
    save: 'Сохранить результат бесплатно',
    authSave: 'Войти и сохранить результат бесплатно',
    previewSaveDisabled: 'Сохранение в этом режиме Preview отключено (тестовая база данных не подключена). Ваш результат не записан.',
    saving: 'Сохранение…',
    saved: 'Результат сохранён в личном кабинете.',
    viewDynamics: 'Открыть «Моё здоровье в динамике» →',
    consentLabel: 'Я даю согласие на обработку и сохранение моего результата самооценки в личном кабинете (бесплатно).',
    cancelHandoff: 'Отменить сохранение',
    handoffTitle: 'Подтвердите сохранение результата',
    signIn: 'Войти, чтобы сохранить результат',
    freeNote: 'Результат доступен без регистрации. Вход нужен только чтобы сохранить историю — это тоже бесплатно.',
    history: 'История и динамика',
    demoHistory: 'Демонстрация графика на синтетических данных (не ваши результаты, в базу не записывается).',
    guestSim: 'Режим гостевого просмотра: сохранение результатов отключено.',
    del: 'Удалить',
    saveOff: 'Сохранение в этом режиме отключено.',
    answered: 'отвечено',
  },
  en: {
    start: 'Start',
    instructions: 'Instructions',
    question: 'Statement',
    of: 'of',
    back: 'Back',
    next: 'Next',
    finish: 'Show result',
    pickOne: 'Choose an answer to continue.',
    result: 'Result',
    noInterp: 'Interpretation, thresholds and categories are not applied.',
    repeat: 'Start over',
    save: 'Save result for free',
    authSave: 'Sign in & save result for free',
    previewSaveDisabled: 'Saving is disabled in this Preview mode (test database is not connected). Your result has not been saved.',
    saving: 'Saving…',
    saved: 'Result saved to your account.',
    viewDynamics: 'Open "My health dynamics" →',
    consentLabel: 'I consent to processing and saving my self-assessment result in my account (free).',
    cancelHandoff: 'Cancel saving',
    handoffTitle: 'Confirm saving your result',
    signIn: 'Sign in to save the result',
    freeNote: 'The result is available without registration. Signing in is only needed to save history — also free.',
    history: 'History & trend',
    demoHistory: 'Chart demo on synthetic data (not your results, nothing is written to the database).',
    guestSim: 'Guest view mode: saving results is disabled.',
    del: 'Delete',
    saveOff: 'Saving is disabled in this mode.',
    answered: 'answered',
  },
} as const;

export default function ToolRunner({
  def,
  locale,
  mode,
  canPersist,
  isAuthenticated,
  userId,
}: {
  def: FreeToolDefinition;
  locale: ToolLocale;
  mode: GateMode;
  canPersist: boolean;
  isAuthenticated: boolean;
  userId?: string | null;
}) {
  const t = T[locale];
  const ad = def.adaptations[locale];
  const [step, setStep] = useState<Step>('intro');
  const [answers, setAnswers] = useState<(number | null)[]>(() => Array(def.itemCount).fill(null));
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<ToolScoreResult | null>(null);
  const [saving, setSaving] = useState(false);
  const savingLockRef = useRef(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [pendingNonce, setPendingNonce] = useState<string | null>(null);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [history, setHistory] = useState<SavedToolResultSummary[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [measuredAtIso, setMeasuredAtIso] = useState<string | undefined>(undefined);
  const [observations, setObservations] = useState<{ summary: PreventiveContextSummary | null; doctorNote: string }>({
    summary: null,
    doctorNote: '',
  });
  const started = useRef(false);
  const completedOnce = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const trackParams = useMemo(
    () => ({ toolId: def.toolId, instrumentVersion: def.instrumentVersion, isSynthetic: def.isSynthetic, locale }),
    [def, locale]
  );

  useEffect(() => {
    trackFreeToolsEvent('tool_view', trackParams);
  }, [trackParams]);

  const loadHistory = useCallback(async () => {
    if (!canPersist || !isAuthenticated) return;
    const res = await getFreeToolHistory(def.toolId, locale);
    if (res.success) {
      setHistory(res.items);
      setHistoryError(null);
    } else {
      setHistoryError(res.error);
    }
  }, [canPersist, isAuthenticated, def.toolId, locale]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Restore ephemeral draft after auth redirect without re-taking the questionnaire (004.2 / 004.4)
  useEffect(() => {
    const draft = readPendingToolDraft(def.toolId, Date.now(), userId ?? undefined);
    if (!draft) return;
    const out = scoreTool(def, draft.answers);
    if (!out.ok) {
      clearPendingToolDraft();
      return;
    }
    setAnswers(draft.answers);
    setResult(out.result);
    setPendingNonce(draft.nonce);
    setMeasuredAtIso(new Date(draft.createdAtMs).toISOString());
    setStep('result');
  }, [def, userId]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, index]);

  const choose = (value: number) => {
    if (!started.current) {
      started.current = true;
      trackFreeToolsEvent('tool_start', trackParams);
    }
    setAnswers((prev) => prev.map((a, i) => (i === index ? value : a)));
  };

  const finish = () => {
    const out = scoreTool(def, answers);
    if (!out.ok) return; // incomplete questionnaires are never scored
    setResult(out.result);
    setMeasuredAtIso(new Date().toISOString());
    setStep('result');
    if (!completedOnce.current) {
      completedOnce.current = true;
      trackFreeToolsEvent('tool_complete', trackParams);
    }
  };

  const repeat = () => {
    trackFreeToolsEvent('tool_repeat', trackParams);
    clearPendingToolDraft();
    started.current = false;
    completedOnce.current = false;
    setAnswers(Array(def.itemCount).fill(null));
    setIndex(0);
    setResult(null);
    setFeedback(null);
    setConsentAccepted(false);
    setPendingNonce(null);
    setSavedConfirmed(false);
    setMeasuredAtIso(undefined);
    setStep('intro');
  };

  const startAuthSave = () => {
    if (!result || answers.some((a) => a === null)) return;
    if (isAuthenticated) {
      if (!canPersist) {
        setFeedback({ type: 'err', text: t.saveOff });
        return;
      }
      const el = document.querySelector('[data-testid="save-control-card"]');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const checkbox = document.querySelector<HTMLInputElement>('[data-testid="save-consent-checkbox"]');
      checkbox?.focus();
      return;
    }
    savePendingToolDraft({
      toolId: def.toolId,
      slug: def.slug,
      locale,
      answers: answers as number[],
      ownerKey: 'anon',
    });
    const nextUrl = `/${locale}/tools/${def.slug}?handoff=1`;
    window.location.assign(`/${locale}/login?next=${encodeURIComponent(nextUrl)}`);
  };

  const cancelHandoff = () => {
    clearPendingToolDraft();
    setPendingNonce(null);
    setConsentAccepted(false);
    setFeedback(null);
  };

  const save = async () => {
    if (!consentAccepted || savingLockRef.current) return;
    savingLockRef.current = true;
    setSaving(true);
    setFeedback(null);
    const nonce = pendingNonce || createDraftNonce();
    try {
      // Only answers + explicit consent + nonce are sent; server recomputes score.
      const res = await saveFreeToolResult({
        toolId: def.toolId,
        answers,
        locale,
        consentAccepted: true,
        submissionNonce: nonce,
      });
      if (res.success) {
        clearPendingToolDraft();
        setPendingNonce(null);
        setSavedConfirmed(true);
        trackFreeToolsEvent('tool_save', trackParams);
        setFeedback({ type: 'ok', text: t.saved });
        void loadHistory();
      } else {
        setFeedback({ type: 'err', text: res.error });
      }
    } finally {
      savingLockRef.current = false;
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    const res = await deleteFreeToolResult(def.toolId, id, locale);
    if (res.success) void loadHistory();
    else setFeedback({ type: 'err', text: res.error });
  };

  const current = answers[index];
  const answeredCount = answers.filter((a) => a !== null).length;
  const progressPct = Math.round((answeredCount / def.itemCount) * 100);
  const isLast = index === def.itemCount - 1;

  const historySeries = useMemo(() => groupHistorySeries(history), [history]);
  const demoSeries = useMemo(
    () => (!isAuthenticated && def.isSynthetic && !canPersist ? groupHistorySeries(buildDemoSeries(locale)) : []),
    [isAuthenticated, def.isSynthetic, canPersist, locale]
  );

  const answerProfile = useMemo(() => {
    if (!result || answers.some((a) => a === null)) return null;
    return buildAnswerProfile(def, answers as number[], locale);
  }, [def, result, answers, locale]);

  const interpretation = useMemo(
    () => (result ? resolveScientificInterpretation(def, result, locale) : null),
    [def, result, locale]
  );
  const nextSteps = useMemo(() => resolveNextSteps(def, locale), [def, locale]);

  return (
    <div className="space-y-6" data-testid="tool-runner" data-mode={mode}>
      {mode === 'SYNTHETIC_GUEST_SIM' && (
        <p className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-xs sm:text-sm text-sky-900">{t.guestSim}</p>
      )}

      {step === 'intro' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <h2 ref={headingRef} tabIndex={-1} className="text-xl sm:text-2xl font-bold text-slate-900 outline-none">
            {ad.title}
          </h2>
          <p className="text-sm text-slate-700">{ad.description}</p>
          <div className="text-sm text-slate-700">
            <p className="font-semibold text-slate-900">{t.instructions}</p>
            <p>{ad.instructions}</p>
          </div>
          <button
            type="button"
            data-testid="tool-start"
            onClick={() => setStep('questions')}
            className="min-h-[44px] px-6 rounded-2xl bg-[#1B3B2B] text-white font-bold text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1B3B2B]"
          >
            {t.start}
          </button>
          <p className="text-xs text-slate-500">{t.freeNote}</p>
        </section>
      )}

      {step === 'questions' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          {def.presentation.showProgress && (
            <div>
              <div className="flex justify-between text-xs text-slate-600 mb-1">
                <span>
                  {t.question} {index + 1} {t.of} {def.itemCount}
                </span>
                <span>
                  {answeredCount}/{def.itemCount} {t.answered}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPct}
                className="h-2 w-full rounded-full bg-slate-100"
              >
                <div className="h-2 rounded-full bg-[#1B3B2B]" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          )}

          <fieldset className="space-y-4">
            <legend className="text-base sm:text-lg font-semibold text-slate-900">
              <span ref={headingRef} tabIndex={-1} className="outline-none" data-testid="tool-question">
                {ad.items[index]}
              </span>
            </legend>
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>{ad.scaleMinLabel}</span>
              <span className="text-right">{ad.scaleMaxLabel}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup">
              {def.responseOptions.map((opt) => (
                <label
                  key={opt.value}
                  className={`min-h-[44px] px-3.5 py-2 flex items-center gap-2.5 rounded-xl border text-sm font-medium cursor-pointer focus-within:ring-2 focus-within:ring-[#1B3B2B] ${
                    current === opt.value
                      ? 'bg-[#1B3B2B] text-white border-[#1B3B2B]'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name={`q-${index}`}
                    value={opt.value}
                    checked={current === opt.value}
                    onChange={() => choose(opt.value)}
                    className="sr-only"
                    data-testid={`opt-${opt.value}`}
                  />
                  <span className="font-bold">{opt.value}</span>
                  {opt.label?.[locale] && <span className="text-xs sm:text-sm">— {opt.label[locale]}</span>}
                </label>
              ))}
            </div>
          </fieldset>

          {current === null && <p className="text-xs text-slate-500">{t.pickOne}</p>}

          <div className="flex justify-between gap-3">
            {def.presentation.allowBack ? (
              <button
                type="button"
                data-testid="tool-back"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
                className="min-h-[44px] px-5 rounded-2xl border border-slate-300 text-slate-800 text-sm font-semibold disabled:opacity-40"
              >
                {t.back}
              </button>
            ) : (
              <span />
            )}
            {isLast ? (
              <button
                type="button"
                data-testid="tool-finish"
                disabled={answers.some((a) => a === null)}
                onClick={finish}
                className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold disabled:opacity-40"
              >
                {t.finish}
              </button>
            ) : (
              <button
                type="button"
                data-testid="tool-next"
                disabled={current === null}
                onClick={() => setIndex((i) => Math.min(def.itemCount - 1, i + 1))}
                className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold disabled:opacity-40"
              >
                {t.next}
              </button>
            )}
          </div>
        </section>
      )}

      {step === 'result' && result && interpretation && (
        <div className="space-y-4" data-testid="tool-result">
          <h2 ref={headingRef} tabIndex={-1} className="sr-only outline-none">
            {t.result}
          </h2>

          {/* Level 1.1: Один главный показатель (средний балл) и простая шкала */}
          <QuantitativeResultCard def={def} result={result} locale={locale} measuredAtIso={measuredAtIso} />

          {/* Level 1.2: Понятное объяснение результата */}
          {!def.isSynthetic && interpretation.approved ? (
            <ScientificInterpretationCard interpretation={interpretation} locale={locale} />
          ) : (
            answerProfile && <AnswerSummaryCard profile={answerProfile} locale={locale} scaleMode={def.scaleMode} />
          )}

          {/* Level 1.3: Заметная кнопка бесплатного сохранения (ДО подробного отчёта для врача) */}
          <div className="rounded-3xl border border-brand-sage/40 bg-white p-5 sm:p-6 space-y-3" data-testid="save-control-card">
            {canPersist && isAuthenticated && !savedConfirmed && (
              <div className="space-y-3">
                {pendingNonce && (
                  <p className="text-xs font-semibold text-brand-forest" data-testid="handoff-restored-banner">
                    {t.handoffTitle}
                  </p>
                )}
                <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="save-consent-checkbox"
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-[#1B3B2B]"
                  />
                  <span>{t.consentLabel}</span>
                </label>
              </div>
            )}

            {!canPersist && isAuthenticated && (
              <p
                data-testid="save-preview-disabled"
                className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950"
              >
                {t.previewSaveDisabled}
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              {canPersist && isAuthenticated && !savedConfirmed && (
                <button
                  type="button"
                  data-testid="tool-save"
                  disabled={saving || !consentAccepted}
                  onClick={save}
                  className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold disabled:opacity-40"
                >
                  {saving ? t.saving : t.save}
                </button>
              )}
              {!isAuthenticated && (
                <button
                  type="button"
                  data-testid="tool-auth-save"
                  onClick={startAuthSave}
                  className="min-h-[44px] px-5 rounded-2xl bg-[#1B3B2B] text-white text-sm font-bold"
                >
                  {t.authSave}
                </button>
              )}
              {pendingNonce && !savedConfirmed && (
                <button
                  type="button"
                  data-testid="handoff-cancel"
                  onClick={cancelHandoff}
                  className="min-h-[44px] px-4 rounded-2xl border border-slate-300 text-slate-700 text-sm"
                >
                  {t.cancelHandoff}
                </button>
              )}
              <button
                type="button"
                data-testid="tool-repeat"
                onClick={repeat}
                className="min-h-[44px] px-5 rounded-2xl border border-[#1B3B2B] text-[#1B3B2B] text-sm font-semibold"
              >
                {t.repeat}
              </button>
            </div>
            {feedback && (
              <div className="space-y-1">
                <p
                  role="status"
                  data-testid="save-feedback"
                  className={`text-sm ${feedback.type === 'ok' ? 'text-emerald-800 font-semibold' : 'text-red-800'}`}
                >
                  {feedback.text}
                </p>
                {savedConfirmed && (
                  <a
                    href={`/${locale}/cabinet/dynamics`}
                    data-testid="goto-dynamics"
                    className="inline-block text-xs font-bold text-[#1B3B2B] underline"
                  >
                    {t.viewDynamics}
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Level 1.4: Практические дальнейшие действия и медицинская маршрутизация */}
          {!def.isSynthetic && nextSteps.approved ? (
            <NextStepsCard nextSteps={nextSteps} locale={locale} />
          ) : (
            answerProfile && <NextStepsCombinedCard profile={answerProfile} locale={locale} />
          )}

          {/* Level 1.5: Добровольные дополнительные наблюдения */}
          <PreventiveContextCard locale={locale} onObservationsChange={setObservations} />
        </div>
      )}

      {/* Level 1.6: Персональная динамика и календарное напоминание */}
      <RetentionHistoryCard
        def={def}
        locale={locale}
        canPersist={canPersist}
        isAuthenticated={isAuthenticated}
        hasCurrentResult={Boolean(result)}
        onStartAuthSave={startAuthSave}
        history={history}
        historyError={historyError}
        onRetryHistory={loadHistory}
        historySeries={historySeries}
        demoSeries={demoSeries}
        onDelete={remove}
      />

      {/* Level 2: Раскрываемый подробный результат для врача */}
      {step === 'result' && result && (
        <DoctorDetailedResultCard
          def={def}
          result={result}
          locale={locale}
          measuredAtIso={measuredAtIso}
          preventiveSummary={observations.summary}
          doctorNote={observations.doctorNote}
          history={history}
        />
      )}
    </div>
  );
}

