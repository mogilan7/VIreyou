"use client";

import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Send,
  Loader2,
  Activity,
  ChevronRight,
  CheckCircle2,
  MessageSquare,
  Save,
  Lock,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { talkToAssistant, getPortalAssistantAccess } from '@/app/actions/assistant-action';
import { createClient } from '@/utils/supabase/client';
import { saveTestResult } from '@/actions/save-test';
import { getCurrentPortalUtm, trackEvent } from '@/lib/analytics';
import { buildPortalToBotUrl } from '@/lib/analytics/attribution';
import { isSafeHref } from '@/lib/assistant/safeLink';
import type { VerifiedPortalSource, VerifiedToolLink } from '@/lib/assistant/sources';
import {
  buildTransparentContextPreview,
  type PortalCalculatorContext,
} from '@/lib/assistant/portalContext';
import { Link } from '@/i18n/routing';
import { useLocale } from 'next-intl';

interface AssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialContext?: PortalCalculatorContext | null;
  entryPoint?: string;
}

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  sources?: VerifiedPortalSource[];
  toolLinks?: VerifiedToolLink[];
}

// R05: Tab-scoped volatile sessionStorage (30-min rolling TTL, NEVER localStorage/URL/analytics)
const SESSION_STORAGE_TTL_MS = 30 * 60 * 1000;
function getSessionStorageKey(locale: string): string {
  return `vireyou_assistant_session_v1:${locale}`;
}
interface PersistedTabDialog {
  step: 0 | 1 | 2;
  messages: Message[];
  activeContextApproved: boolean;
  profileContextApproved: boolean;
  skipContext: boolean;
  expiresAt: number;
}
function loadTabDialog(locale: string): PersistedTabDialog | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(getSessionStorageKey(locale));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedTabDialog;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(getSessionStorageKey(locale));
      return null;
    }
    if (!Array.isArray(parsed.messages) || parsed.messages.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}
function saveTabDialog(locale: string, data: Omit<PersistedTabDialog, 'expiresAt'>): void {
  if (typeof window === 'undefined') return;
  try {
    if (data.step === 0 || data.messages.length === 0) {
      window.sessionStorage.removeItem(getSessionStorageKey(locale));
      return;
    }
    const payload: PersistedTabDialog = {
      ...data,
      expiresAt: Date.now() + SESSION_STORAGE_TTL_MS,
    };
    window.sessionStorage.setItem(getSessionStorageKey(locale), JSON.stringify(payload));
  } catch {
    // ignore storage quota/privacy-mode errors cleanly
  }
}
function clearTabDialog(locale: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getSessionStorageKey(locale));
  } catch {
    // ignore
  }
}

const SAFE_MARKDOWN_ELEMENTS = [
  'p',
  'strong',
  'em',
  'ul',
  'ol',
  'li',
  'h3',
  'h4',
  'blockquote',
  'code',
  'a',
  'br',
] as const;

function SafeAssistantMarkdown({ content }: { content: string }) {
  return (
    <div className="space-y-2 break-words [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml={true}
        allowedElements={[...SAFE_MARKDOWN_ELEMENTS]}
        unwrapDisallowed={true}
        components={{
          p: ({ children }) => <p className="leading-relaxed mb-1.5 last:mb-0">{children}</p>,
          strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          h3: ({ children }) => <h3 className="font-bold text-slate-900 text-sm mt-2 mb-1">{children}</h3>,
          h4: ({ children }) => <h4 className="font-semibold text-slate-900 text-sm mt-1.5 mb-1">{children}</h4>,
          ul: ({ children }) => <ul className="list-disc pl-4 space-y-1 my-1.5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-4 space-y-1 my-1.5">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[#1B3B2B]/40 pl-3 italic text-slate-700 my-1.5">
              {children}
            </blockquote>
          ),
          code: ({ children }) => (
            <code className="bg-slate-200/70 px-1 py-0.5 rounded text-xs font-mono break-all">{children}</code>
          ),
          a: ({ href, children }) => {
            const safe = typeof href === 'string' && isSafeHref(href);
            if (!safe) {
              return <span className="font-medium text-slate-700">{children}</span>;
            }
            const isExternal = href.startsWith('http://') || href.startsWith('https://');
            return (
              <a
                href={href}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                className="text-[#1B3B2B] font-semibold underline hover:opacity-80 break-all"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default function AssistantModal({
  isOpen,
  onClose,
  initialContext = null,
  entryPoint = 'portal_modal',
}: AssistantModalProps) {
  const locale = useLocale();
  const isRu = locale === 'ru';
  const lang: 'ru' | 'en' = isRu ? 'ru' : 'en';

  const [step, setStep] = useState<0 | 1 | 2>(0); // 0: Context Consent or Form, 1: Chat, 2: Report
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [portalEnabled, setPortalEnabled] = useState(true);
  const [hasBetaAccess, setHasBetaAccess] = useState(false);

  // Explicit context-sharing consent state (UX-003.2)
  const [contextConsentChecked, setContextConsentChecked] = useState(false);
  const [activeContextApproved, setActiveContextApproved] = useState(false);
  const [skipContext, setSkipContext] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // A05: NEVER pre-fill defaults (no sex:'male' / activity:'medium') and NEVER auto-load DB profile without consent
  const [formData, setFormData] = useState({
    age: '',
    sex: '',
    height: '',
    weight: '',
    waist: '',
    hips: '',
    activity: '',
  });
  const [profileContextApproved, setProfileContextApproved] = useState(false);

  // Escape key closes modal cleanly
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Server-verified access & kill-switch check when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const checkAuth = async () => {
      setAuthLoading(true);
      try {
        const access = await getPortalAssistantAccess();
        if (cancelled) return;
        setPortalEnabled(access.enabled);
        setHasBetaAccess(access.hasBetaAccess);

        if (access.authenticated) {
          const supabase = createClient();
          const { data: { user: authUser } } = await supabase.auth.getUser();
          if (cancelled) return;
          setUser(authUser);
          // A05: Do NOT auto-load profile fields from DB into formData without explicit user consent.
        } else {
          setUser(null);
        }
      } catch {
        if (!cancelled) {
          setPortalEnabled(true);
          setHasBetaAccess(false);
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    };
    checkAuth();
    return () => { cancelled = true; };
  }, [isOpen]);

  // R05: Restore active tab-scoped dialog on open (unless a new calculator context consent is explicitly requested)
  useEffect(() => {
    if (!isOpen) return;
    if (messages.length === 0 && !initialContext) {
      const saved = loadTabDialog(locale);
      if (saved) {
        setStep(saved.step);
        setMessages(saved.messages);
        setActiveContextApproved(saved.activeContextApproved);
        setProfileContextApproved(saved.profileContextApproved);
        setSkipContext(saved.skipContext);
      }
    }
  }, [isOpen, locale, initialContext]);

  // R05: Keep volatile tab-scoped sessionStorage synced while dialog is active
  useEffect(() => {
    if (step >= 1 && messages.length > 0) {
      saveTabDialog(locale, {
        step,
        messages,
        activeContextApproved,
        profileContextApproved,
        skipContext,
      });
    }
  }, [locale, step, messages, activeContextApproved, profileContextApproved, skipContext]);

  const resetDialog = () => {
    clearTabDialog(locale);
    setStep(0);
    setMessages([]);
    setInputMessage('');
    setActiveContextApproved(false);
    setProfileContextApproved(false);
    setContextConsentChecked(false);
    setSkipContext(false);
    setSaveSuccess(false);
    setFormData({
      age: '',
      sex: '',
      height: '',
      weight: '',
      waist: '',
      hips: '',
      activity: '',
    });
  };

  if (!isOpen) return null;

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const getExplicitFormData = (allowProfileForm: boolean): Record<string, string> => {
    if (!allowProfileForm) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(formData)) {
      const trimmed = String(v || '').trim();
      if (trimmed) out[k] = trimmed;
    }
    return out;
  };

  const buildContextPayload = (approvedCalc: boolean, allowProfileForm: boolean) => {
    const explicitForm = getExplicitFormData(allowProfileForm);
    return {
      consentGiven: approvedCalc,
      profileConsentGiven: allowProfileForm && Object.keys(explicitForm).length > 0,
      resultId: approvedCalc ? initialContext?.resultId : undefined,
      calculatorSummary: approvedCalc && initialContext
        ? {
            testType: initialContext.testType,
            score: initialContext.score,
            interpretation: initialContext.interpretation,
            goal: initialContext.goal,
            activity: initialContext.activity,
            mealsPerDay: initialContext.mealsPerDay,
          }
        : undefined,
      enforceBetaCheck: true,
      lang,
    };
  };

  const startAssistant = async (withContext: boolean, withProfileForm: boolean = false) => {
    setActiveContextApproved(withContext);
    setProfileContextApproved(withProfileForm);
    setStep(1);
    setLoading(true);
    trackEvent('assistant_session_started', {
      channel: 'portal',
      entry_point: entryPoint,
      lang,
      has_context: withContext,
    });
    try {
      const explicitForm = getExplicitFormData(withProfileForm);
      const response = await talkToAssistant([], explicitForm, buildContextPayload(withContext, withProfileForm));
      setMessages([{
        role: 'assistant',
        content: response.content,
        sources: (response as any).sources || [],
        toolLinks: (response as any).toolLinks || [],
      }]);
    } catch {
      setMessages([
        {
          role: 'assistant',
          content: isRu
            ? 'Произошла ошибка при запуске ассистента. Пожалуйста, попробуйте ещё раз.'
            : 'An error occurred while starting the assistant. Please try again.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async () => {
    if (!inputMessage.trim() || loading) return;

    const userMessage: Message = { role: 'user', content: inputMessage };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInputMessage('');
    setLoading(true);

    trackEvent(updatedMessages.length > 2 ? 'assistant_followup' : 'assistant_question_submitted', {
      channel: 'portal',
      lang,
      has_context: activeContextApproved,
    });

    try {
      const explicitForm = getExplicitFormData(profileContextApproved);
      const response = await talkToAssistant(
        updatedMessages.map(({ role, content }) => ({ role, content })),
        explicitForm,
        buildContextPayload(activeContextApproved, profileContextApproved)
      );
      setMessages([
        ...updatedMessages,
        {
          role: 'assistant',
          content: response.content,
          sources: (response as any).sources || [],
          toolLinks: (response as any).toolLinks || [],
        },
      ]);
    } catch {
      setMessages([
        ...updatedMessages,
        {
          role: 'assistant',
          content: isRu
            ? 'Ошибка соединения с ассистентом. Пожалуйста, попробуйте ещё раз.'
            : 'Connection error with the assistant. Please try again.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const triggerFinish = async () => {
    setLoading(true);
    const finishMessage: Message = {
      role: 'user',
      content: isRu
        ? 'Сформируйте, пожалуйста, итоговый отчёт по нашему диалогу (для специалиста и для меня) строго на основе данных, которые я сообщил(а) и разрешил(а) использовать.'
        : 'Please generate a final summary report strictly based on the information I shared and consented to use.',
    };
    const updatedMessages = [...messages, finishMessage];
    setMessages(updatedMessages);

    try {
      const explicitForm = getExplicitFormData(profileContextApproved);
      const response = await talkToAssistant(
        updatedMessages.map(({ role, content }) => ({ role, content })),
        explicitForm,
        buildContextPayload(activeContextApproved, profileContextApproved)
      );
      setMessages([
        ...updatedMessages,
        {
          role: 'assistant',
          content: response.content,
          sources: (response as any).sources || [],
          toolLinks: (response as any).toolLinks || [],
        },
      ]);
      setStep(2);
    } catch {
      setMessages([
        ...updatedMessages,
        {
          role: 'assistant',
          content: isRu ? 'Не удалось сформировать отчёт. Попробуйте позже.' : 'Failed to generate report. Please try again later.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToRecommendations = async () => {
    if (!user || isSaving || saveSuccess) return;
    setIsSaving(true);
    try {
      const reportContent = messages.length > 0 ? messages[messages.length - 1].content : '';
      const idsMatch = reportContent.match(/===RECOMMENDED_TEST_IDS===\s*([\s\S]*?)(\n|$)/);
      const recommendedTests = idsMatch
        ? idsMatch[1].replace(/[\[\]\s\(\)]/g, '').split(',').filter(Boolean)
        : [];

      const response = await saveTestResult({
        testType: 'ai-recommendation',
        score: 0,
        interpretation: isRu ? 'ИИ-рекомендации по итогам диалога' : 'AI lifestyle summary',
        rawData: {
          report: reportContent.split('===RECOMMENDED_TEST_IDS===')[0].trim(),
          recommendedTests,
        },
      });

      if (response.success) {
        setSaveSuccess(true);
      } else {
        alert(isRu ? `Ошибка сохранения: ${response.error}` : `Save error: ${response.error}`);
      }
    } catch {
      alert(isRu ? 'Произошла ошибка при сохранении' : 'An error occurred while saving');
    } finally {
      setIsSaving(false);
    }
  };

  const contextPreviewItems = initialContext ? buildTransparentContextPreview(initialContext, lang) : [];
  const showContextConsentStep = step === 0 && Boolean(initialContext) && !skipContext;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vireyou-assistant-modal-title"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[200] flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-2xl bg-white rounded-2xl sm:rounded-[2rem] shadow-2xl overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col">
        {/* High-contrast WCAG AA Header (#1B3B2B + pure white text) */}
        <div className="bg-[#1B3B2B] px-5 py-5 sm:px-8 sm:py-6 text-white relative flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="p-2.5 bg-white/15 rounded-2xl shrink-0">
              <MessageSquare className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 id="vireyou-assistant-modal-title" className="text-lg sm:text-xl font-bold tracking-tight text-white">
                  {isRu ? 'ИИ-ассистент VIReYou' : 'VIReYou AI Assistant'}
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-100 border border-emerald-300/30">
                  {isRu ? 'Закрытая бета' : 'Closed Beta'}
                </span>
              </div>
              <p className="text-emerald-100 text-xs sm:text-sm font-normal mt-0.5 truncate">
                {isRu ? 'Помощник по образу жизни (не заменяет врача)' : 'Lifestyle companion (not medical advice)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isRu ? 'Закрыть окно ассистента' : 'Close assistant modal'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-7 flex flex-col">
          {/* Loading access check */}
          {authLoading && (
            <div className="flex-1 flex flex-col items-center justify-center py-12 space-y-3">
              <Loader2 className="w-8 h-8 text-[#1B3B2B] animate-spin" />
              <p className="text-xs text-slate-600">{isRu ? 'Проверка доступа...' : 'Checking access...'}</p>
            </div>
          )}

          {/* Kill-switch disabled state (P13) */}
          {!authLoading && !portalEnabled && (
            <div className="my-auto max-w-md mx-auto text-center space-y-4 py-6">
              <div className="p-4 bg-amber-50 rounded-full w-16 h-16 flex items-center justify-center mx-auto border border-amber-200">
                <AlertTriangle className="w-8 h-8 text-amber-700" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">
                {isRu ? 'Ассистент временно на обслуживании' : 'Assistant Temporarily Unavailable'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isRu
                  ? 'ИИ-ассистент на портале временно отключён для технического обслуживания. Калькуляторы, дневник и медицинский архив работают в обычном режиме.'
                  : 'The Portal AI Assistant is temporarily disabled for maintenance. Calculators, diary, and medical archive continue to work normally.'}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-3.5 bg-[#1B3B2B] text-white rounded-2xl font-semibold text-sm hover:bg-[#132B1F]"
              >
                {isRu ? 'Закрыть' : 'Close'}
              </button>
            </div>
          )}

          {/* Guest or Non-Beta Closed Beta Honest Preview (P08) */}
          {!authLoading && portalEnabled && (!user || !hasBetaAccess) && (
            <div className="space-y-5 my-auto max-w-md mx-auto w-full text-center py-4">
              <div className="p-4 bg-emerald-50 rounded-full w-16 h-16 flex items-center justify-center mx-auto border border-emerald-200">
                <Lock className="w-8 h-8 text-[#1B3B2B]" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                  {isRu ? 'Закрытое бета-тестирование ИИ-ассистента' : 'AI Assistant Closed Beta'}
                </h2>
                <p className="text-slate-600 text-sm leading-relaxed">
                  {!user
                    ? (isRu
                        ? 'ИИ-ассистент VIReYou сейчас открыт для ограниченной группы бета-тестировщиков. Войдите в аккаунт, если у вас уже есть бета-доступ, либо пользуйтесь калькуляторами и дневником в Telegram.'
                        : 'The VIReYou AI Assistant is currently in closed beta. Sign in if you have beta access, or use our calculators and Telegram diary.')
                    : (isRu
                        ? 'Ваш аккаунт пока не включён в закрытую бету ИИ-ассистента. Мы расширяем доступ поэтапно после проверок безопасности. Все калькуляторы, медицинский архив и дневник в Telegram доступны уже сейчас.'
                        : 'Your account is not in the closed AI beta yet. We expand access gradually after safety checks. All calculators, medical archive, and the Telegram diary are available now.')}
                </p>
              </div>

              <div className="text-left bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1.5 text-xs text-slate-700">
                <p className="font-semibold text-slate-900">
                  {isRu ? 'Что важно знать:' : 'Good to know:'}
                </p>
                <p>• {isRu ? 'Портальный ассистент помогает разобрать образ жизни и подобрать диагностику (без медицинских диагнозов).' : 'Portal assistant helps review lifestyle goals and diagnostic tools (not medical diagnosis).'}</p>
                <p>• {isRu ? 'Научные ссылки с DOI поддерживаются в Telegram-контуре беты (@vireyou_bot).' : 'Verified DOI scientific citations are supported in the Telegram beta (@vireyou_bot).'}</p>
              </div>

              <div className="flex flex-col gap-3 pt-1">
                {!user && (
                  <Link
                    href="/login"
                    onClick={onClose}
                    className="w-full px-6 py-3.5 bg-[#1B3B2B] text-white rounded-2xl font-bold text-sm text-center hover:bg-[#132B1F] transition-colors"
                  >
                    {isRu ? 'Войти в аккаунт' : 'Sign In'}
                  </Link>
                )}
                <a
                  href={buildPortalToBotUrl('portal', getCurrentPortalUtm())}
                  onClick={() => trackEvent('assistant_related_tool_click', { channel: 'portal', tool_slug: 'telegram_bot' })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-6 py-3.5 bg-[#2AABEE] hover:bg-[#229ED9] text-white rounded-2xl font-bold text-sm text-center transition-colors"
                >
                  {isRu ? 'Открыть дневник @vireyou_bot' : 'Open @vireyou_bot Diary'}
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  {isRu ? 'Вернуться на страницу' : 'Return to page'}
                </button>
              </div>
            </div>
          )}

          {/* Step 0A: Explicit Context Consent Card for Calculator/Archive Result (P03, P04) */}
          {!authLoading && portalEnabled && user && hasBetaAccess && showContextConsentStep && (
            <div className="space-y-5 my-auto max-w-lg mx-auto w-full py-2">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 shrink-0">
                  <ShieldCheck className="w-5 h-5 text-[#1B3B2B]" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {isRu ? 'Согласие на передачу контекста результата' : 'Consent to Share Result Context'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    {isRu
                      ? 'В диалог с ассистентом будут переданы только перечисленные ниже обезличенные параметры:'
                      : 'Only the anonymized parameters listed below will be shared with the assistant for this chat:'}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2 text-sm">
                {contextPreviewItems.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-4 border-b border-slate-200/60 last:border-0 pb-1.5 last:pb-0">
                    <span className="text-slate-500 text-xs">{item.label}</span>
                    <span className="text-slate-900 font-semibold text-xs text-right">{item.value}</span>
                  </div>
                ))}
              </div>

              <p className="text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200/70 rounded-xl p-3">
                🔒 {isRu
                  ? 'Ваше имя, email, Telegram ID и другие личные идентификаторы НЕ передаются в ИИ-модель и НЕ попадают в аналитику.'
                  : 'Your name, email, Telegram ID, and other personal identifiers are NEVER sent to the AI model or analytics.'}
              </p>

              <label className="flex items-start gap-3 cursor-pointer p-3 rounded-xl border border-slate-200 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={contextConsentChecked}
                  onChange={(e) => setContextConsentChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#1B3B2B] shrink-0"
                />
                <span className="text-xs sm:text-sm text-slate-800 leading-snug">
                  {isRu
                    ? 'Я согласен(на) передать указанные обезличенные параметры результата в текущий диалог (не является медицинской консультацией).'
                    : 'I consent to share the anonymized result parameters above in this conversation (wellness discussion, not medical advice).'}
                </span>
              </label>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={!contextConsentChecked}
                  onClick={() => startAssistant(true, false)}
                  className="w-full py-3.5 px-6 bg-[#1B3B2B] hover:bg-[#132B1F] disabled:opacity-40 disabled:pointer-events-none text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{isRu ? 'Обсудить результат с ассистентом' : 'Discuss Result with Assistant'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSkipContext(true);
                    setContextConsentChecked(false);
                    setActiveContextApproved(false);
                    setProfileContextApproved(false);
                    clearTabDialog(locale);
                    startAssistant(false, false);
                  }}
                  className="w-full py-3 px-4 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-2xl font-semibold text-xs sm:text-sm transition-colors"
                >
                  {isRu ? 'Продолжить без передачи результата' : 'Continue without sharing result'}
                </button>
              </div>
            </div>
          )}

          {/* Step 0B: Anonymized Intake Form (beta users without calculator context, or after declining context) */}
          {!authLoading && portalEnabled && user && hasBetaAccess && step === 0 && !showContextConsentStep && (
            <div className="space-y-5 my-auto max-w-md mx-auto w-full py-2">
              <div className="text-center space-y-1.5">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  {isRu ? 'Обезличенные вводные параметры' : 'Anonymized Baseline Parameters'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  {isRu
                    ? 'Имя, email и контакты не передаются в ИИ. Поля необязательны.'
                    : 'Name, email, and contacts are never sent to AI. All fields are optional.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">{isRu ? 'Возраст' : 'Age'}</label>
                  <input type="number" name="age" value={formData.age} onChange={handleInputChange} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#1B3B2B]" placeholder="35" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">{isRu ? 'Пол' : 'Sex'}</label>
                  <select name="sex" value={formData.sex} onChange={handleInputChange} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#1B3B2B]">
                    <option value="">{isRu ? 'Не указано' : 'Not specified'}</option>
                    <option value="male">{isRu ? 'Мужской' : 'Male'}</option>
                    <option value="female">{isRu ? 'Женский' : 'Female'}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">{isRu ? 'Рост (см)' : 'Height (cm)'}</label>
                  <input type="number" name="height" value={formData.height} onChange={handleInputChange} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#1B3B2B]" placeholder="175" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">{isRu ? 'Вес (кг)' : 'Weight (kg)'}</label>
                  <input type="number" name="weight" value={formData.weight} onChange={handleInputChange} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#1B3B2B]" placeholder="70" />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">{isRu ? 'Активность' : 'Activity'}</label>
                <select name="activity" value={formData.activity} onChange={handleInputChange} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#1B3B2B]">
                  <option value="">{isRu ? 'Не указано' : 'Not specified'}</option>
                  <option value="low">{isRu ? 'Сидячий образ жизни' : 'Sedentary'}</option>
                  <option value="medium">{isRu ? 'Средняя активность (1–3 тренировки)' : 'Moderate (1–3 workouts)'}</option>
                  <option value="high">{isRu ? 'Высокая активность' : 'High activity'}</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => startAssistant(false, true)}
                className="w-full px-6 py-3.5 bg-[#1B3B2B] hover:bg-[#132B1F] text-white rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
              >
                {isRu ? 'Начать диалог' : 'Start Conversation'} <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Step 1: Chat Interface (P07) */}
          {!authLoading && portalEnabled && user && hasBetaAccess && step === 1 && (
            <div className="flex flex-col h-full min-h-[340px]">
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 pb-4">
                {messages.filter((m) => m.role !== 'system').map((msg, i) => (
                  <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[92%] sm:max-w-[88%] p-3.5 rounded-2xl border text-sm leading-relaxed overflow-hidden ${
                        msg.role === 'user'
                          ? 'bg-[#1B3B2B] text-white border-[#1B3B2B] rounded-br-none whitespace-pre-wrap break-words'
                          : 'bg-slate-50 border-slate-200 text-slate-800 rounded-bl-none'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        msg.content
                      ) : (
                        <SafeAssistantMarkdown content={msg.content} />
                      )}
                      {msg.role === 'assistant' && Array.isArray(msg.sources) && msg.sources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1B3B2B]">
                            {isRu ? '📚 Проверенные источники VIReYou' : '📚 Verified VIReYou Sources'}
                          </div>
                          <ul className="space-y-1.5 text-xs text-slate-700">
                            {msg.sources.map((src) => (
                              <li key={src.id} className="leading-snug break-words">
                                <span className="font-medium text-slate-900">{src.title}</span>
                                {src.year ? ` (${src.year})` : ''}
                                {src.evidenceLevel ? ` — ${src.evidenceLevel}` : ''}
                                {src.url && isSafeHref(src.url) && (
                                  <>
                                    {' '}
                                    <a
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[#1B3B2B] font-semibold underline break-all"
                                    >
                                      {src.doi ? `DOI: ${src.doi}` : (isRu ? 'Источник' : 'Source')}
                                    </a>
                                  </>
                                )}
                                {src.limitations && (
                                  <div className="text-[11px] text-amber-800 mt-0.5">
                                    ⚠️ {isRu ? 'Ограничение исходной публикации: ' : 'Original publication limitation: '}
                                    {src.limitations}
                                  </div>
                                )}
                                {src.assistantClinicalNote && (
                                  <div className="text-[11px] text-[#1B3B2B] font-medium bg-emerald-50/80 border border-emerald-200/70 rounded-lg px-2 py-1 mt-1">
                                    🛡️ {src.assistantClinicalNote}
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {msg.role === 'assistant' && Array.isArray(msg.toolLinks) && msg.toolLinks.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap gap-2">
                          {msg.toolLinks.filter((t) => isSafeHref(t.href)).map((tool) => (
                            <a
                              key={tool.slug}
                              href={tool.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => trackEvent('assistant_related_tool_click', { channel: 'portal', tool_slug: tool.slug })}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B3B2B] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-xl px-2.5 py-1 transition-colors"
                            >
                              🔗 {tool.label}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl rounded-bl-none flex items-center gap-2">
                      <Loader2 className="w-4 h-4 text-[#1B3B2B] animate-spin" />
                      <span className="text-xs text-slate-600">{isRu ? 'Ассистент готовит ответ...' : 'Assistant is thinking...'}</span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="border-t border-slate-200 pt-3 space-y-2.5 shrink-0">
                <div className="flex justify-between items-center gap-2 px-1">
                  <button
                    type="button"
                    onClick={triggerFinish}
                    className="text-xs font-bold text-[#1B3B2B] hover:underline flex items-center gap-1 disabled:text-slate-400"
                    disabled={loading || messages.length < 3}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isRu ? 'Завершить и получить итоги' : 'Finish & Get Summary'}
                  </button>
                  <button
                    type="button"
                    onClick={resetDialog}
                    disabled={loading}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 disabled:opacity-40"
                  >
                    {isRu ? 'Новый диалог' : 'New chat'}
                  </button>
                </div>

                <div className="flex gap-2">
                  <textarea
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    placeholder={isRu ? 'Напишите ваш вопрос...' : 'Type your message...'}
                    className="flex-1 p-3 bg-slate-50 border border-slate-300 rounded-2xl focus:border-[#1B3B2B] focus:bg-white outline-none resize-none text-sm h-20"
                    rows={2}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                      }
                    }}
                    disabled={loading}
                  />
                  <button
                    type="button"
                    onClick={sendMessage}
                    disabled={!inputMessage.trim() || loading}
                    aria-label={isRu ? 'Отправить сообщение' : 'Send message'}
                    className="px-4 bg-[#1B3B2B] hover:bg-[#132B1F] text-white rounded-2xl font-bold flex items-center justify-center disabled:opacity-40"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Final Report */}
          {!authLoading && portalEnabled && user && hasBetaAccess && step === 2 && (
            <div className="flex flex-col h-full space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6 text-[#1B3B2B]" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {isRu ? 'Итоги диалога' : 'Conversation Summary'}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {isRu ? 'Ориентиры по образу жизни VIReYou' : 'VIReYou lifestyle roadmap'}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-800">
                {messages.length > 0 && (
                  <>
                    <SafeAssistantMarkdown
                      content={messages[messages.length - 1].content.split('===RECOMMENDED_TEST_IDS===')[0].trim()}
                    />
                    {Array.isArray(messages[messages.length - 1].sources) && (messages[messages.length - 1].sources?.length || 0) > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1B3B2B]">
                          {isRu ? '📚 Проверенные источники VIReYou' : '📚 Verified VIReYou Sources'}
                        </div>
                        <ul className="space-y-1 text-xs text-slate-700">
                          {messages[messages.length - 1].sources!.map((src) => (
                            <li key={src.id}>
                              <span className="font-medium text-slate-900">{src.title}</span>
                              {src.year ? ` (${src.year})` : ''}
                              {src.url && isSafeHref(src.url) && (
                                <>
                                  {' '}
                                  <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-[#1B3B2B] font-semibold underline">
                                    {src.doi ? `DOI: ${src.doi}` : (isRu ? 'Источник' : 'Source')}
                                  </a>
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-col gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="w-full py-3 rounded-2xl font-semibold text-sm border border-[#1B3B2B] text-[#1B3B2B] hover:bg-emerald-50 transition-colors"
                >
                  {isRu ? 'Продолжить диалог' : 'Continue conversation'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveToRecommendations}
                  disabled={isSaving || saveSuccess}
                  className="w-full py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 bg-[#1B3B2B] hover:bg-[#132B1F] text-white disabled:opacity-60"
                >
                  {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {saveSuccess
                    ? (isRu ? 'Сохранено в кабинет' : 'Saved to Cabinet')
                    : (isRu ? 'Сохранить в личный кабинет' : 'Save to Cabinet')}
                </button>
                <a
                  href={buildPortalToBotUrl('portal', getCurrentPortalUtm())}
                  onClick={() => trackEvent('assistant_related_tool_click', { channel: 'portal', tool_slug: 'telegram_bot' })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 bg-[#2AABEE] text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2"
                >
                  <Activity className="w-4 h-4" />
                  {isRu ? 'Перейти в @vireyou_bot' : 'Continue in @vireyou_bot'}
                </a>
                <div className="flex justify-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={resetDialog}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {isRu ? 'Начать новый диалог' : 'Start new chat'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    {isRu ? 'Закрыть окно' : 'Close'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
