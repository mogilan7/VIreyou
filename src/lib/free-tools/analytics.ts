import { trackEvent } from '@/lib/analytics';
import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-001.7 — Generic aggregated product analytics. Payload is strictly allow-listed:
 * NEVER answers, scores, categories, result ids, UTM values or free text.
 */
export type FreeToolsEvent =
  | 'free_tools_view'
  | 'tool_view'
  | 'tool_start'
  | 'tool_complete'
  | 'tool_save'
  | 'tool_repeat'
  | 'save_prompt_view'
  | 'save_cta_click'
  | 'tool_reminder_set';

export const FREE_TOOLS_EVENTS: FreeToolsEvent[] = [
  'free_tools_view',
  'tool_view',
  'tool_start',
  'tool_complete',
  'tool_save',
  'tool_repeat',
  'save_prompt_view',
  'save_cta_click',
  'tool_reminder_set',
];

export interface FreeToolsPayload {
  tool_id?: string;
  instrument_version?: string;
  is_synthetic?: boolean;
  locale: ToolLocale;
}

const SAFE_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export function buildFreeToolsPayload(params: {
  toolId?: string;
  instrumentVersion?: string;
  isSynthetic?: boolean;
  locale: ToolLocale;
}): FreeToolsPayload {
  const payload: FreeToolsPayload = { locale: params.locale === 'en' ? 'en' : 'ru' };
  if (params.toolId && SAFE_ID.test(params.toolId)) payload.tool_id = params.toolId;
  if (params.instrumentVersion && SAFE_ID.test(params.instrumentVersion)) {
    payload.instrument_version = params.instrumentVersion;
  }
  if (typeof params.isSynthetic === 'boolean') payload.is_synthetic = params.isSynthetic;
  return payload;
}

export function trackFreeToolsEvent(event: FreeToolsEvent, params: Parameters<typeof buildFreeToolsPayload>[0]): void {
  if (typeof window === 'undefined') return;
  void trackEvent(event, buildFreeToolsPayload(params), 'portal');
}

