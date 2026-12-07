import { trackEvent } from '@/lib/analytics';
import { isSensitiveValue } from '@/lib/analytics/attribution';
import type { ToolFssLocale } from './types';

export type ToolFssAnalyticsEvent =
  | 'tool_fss_view'
  | 'tool_fss_start'
  | 'tool_fss_complete'
  | 'tool_fss_save'
  | 'tool_fss_assistant_click'
  | 'tool_fss_telegram_click';

export interface ToolFssAnalyticsPayload {
  tool: 'tool_fss';
  questionnaire_version: string;
  is_synthetic: boolean;
  locale: ToolFssLocale;
  utm_term?: string;
}

const SAFE_UTM_TERM_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const UUID_LIKE_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const NUMERIC_ONLY_RE = /^\d+(?:[.,_-]\d+)*$/;
const FORBIDDEN_UTM_KEYWORDS_RE =
  /(score|mean|sum|answer|answers|result|resultid|category|severity|fatigue_level|clinical|diagnos|token|email|phone|user_id|userid)/i;

/**
 * Strictly validates utm_term for TOOL-FSS analytics (FSS-R04 / DEV-001).
 * Drops sensitive values, UUIDs, numeric score/answer encodings, and health/result keywords.
 */
export function sanitizeToolFssUtmTerm(raw: string | null | undefined): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  if (!SAFE_UTM_TERM_RE.test(trimmed)) return undefined;
  if (isSensitiveValue(trimmed)) return undefined;
  if (UUID_LIKE_RE.test(trimmed)) return undefined;
  if (NUMERIC_ONLY_RE.test(trimmed)) return undefined;
  if (FORBIDDEN_UTM_KEYWORDS_RE.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Strictly builds an anonymized marketing analytics payload for TOOL-FSS (DEV-001 / FSS-R04 compliant).
 * NEVER includes individual answers, scores, sums, fatigue categories, result IDs, or medical data.
 */
export function buildToolFssAnalyticsPayload(params: {
  questionnaireVersion: string;
  isSynthetic: boolean;
  locale: ToolFssLocale;
  utmTerm?: string | null;
}): ToolFssAnalyticsPayload {
  const payload: ToolFssAnalyticsPayload = {
    tool: 'tool_fss',
    questionnaire_version: params.questionnaireVersion,
    is_synthetic: params.isSynthetic,
    locale: params.locale,
  };
  const safeTerm = sanitizeToolFssUtmTerm(params.utmTerm);
  if (safeTerm) {
    payload.utm_term = safeTerm;
  }
  return payload;
}

export function trackToolFssEvent(
  event: ToolFssAnalyticsEvent,
  params: {
    questionnaireVersion: string;
    isSynthetic: boolean;
    locale: ToolFssLocale;
  }
): void {
  if (typeof window === 'undefined') return;
  let utmTerm: string | null = null;
  try {
    utmTerm = new URLSearchParams(window.location.search).get('utm_term');
  } catch {
    utmTerm = null;
  }
  const meta = buildToolFssAnalyticsPayload({ ...params, utmTerm });
  trackEvent(event, meta, 'portal');
}

