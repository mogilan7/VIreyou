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

/**
 * Strictly builds an anonymized marketing analytics payload for TOOL-FSS (DEV-001 compliant).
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
  const rawTerm = (params.utmTerm || '').trim();
  if (rawTerm && rawTerm.length <= 128 && !isSensitiveValue(rawTerm)) {
    payload.utm_term = rawTerm;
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

