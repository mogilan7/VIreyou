/**
 * UX-003 Section 7 — Centralized, strictly anonymized Assistant Analytics.
 *
 * Enforces:
 *   - Fixed 10-event dictionary (reuses public."AnalyticsEvent" — zero DB migration, 100% backward-compatible with DEV-001).
 *   - Strict metadata whitelist: NEVER allows question texts, answers, voice transcripts, PII, or medical metrics.
 *   - Separates usefulness, scientific_accuracy, safety, fallback/refusal, knowledge_gap, and technical_error dimensions.
 *   - Automatically tags internal users via `isInternalUserId`.
 */
import prisma from '../prisma';
import { isInternalUserId } from '../../config/internal-traffic';

export const ASSISTANT_ANALYTICS_EVENTS = [
    'assistant_entry_click',
    'assistant_session_started',
    'assistant_question_submitted',
    'assistant_answer_delivered',
    'assistant_followup',
    'assistant_feedback',
    'assistant_sources_opened',
    'assistant_related_tool_click',
    'assistant_session_ended',
    'assistant_knowledge_gap',
] as const;

export type AssistantAnalyticsEventName = (typeof ASSISTANT_ANALYTICS_EVENTS)[number];

export type AssistantAnalyticsMeta = {
    channel?: 'telegram' | 'portal';
    entry_point?: string;
    input_type?: 'text' | 'voice' | 'calculator_context';
    mode?: string;
    lang?: 'ru' | 'en';
    outcome?: 'success' | 'fallback' | 'safety_stop' | 'knowledge_gap' | 'technical_error' | 'beta_blocked' | 'kill_switch';
    dimension?: 'usefulness' | 'scientific_accuracy' | 'safety' | 'refusal' | 'knowledge_gap' | 'technical_error';
    rating?: 'helpful' | 'not_helpful';
    reason_category?: string;
    is_scientific_flag?: boolean;
    is_fallback?: boolean;
    safety_blocked?: boolean;
    card_count?: number;
    turn_number?: number;
    end_reason?: 'explicit_exit' | 'nav_exit' | 'ttl_expired' | 'kill_switch';
    domain?: string;
    tool_slug?: string;
    has_context?: boolean;
    is_internal?: boolean;
};

const ALLOWED_META_KEYS = new Set<keyof AssistantAnalyticsMeta>([
    'channel',
    'entry_point',
    'input_type',
    'mode',
    'lang',
    'outcome',
    'dimension',
    'rating',
    'reason_category',
    'is_scientific_flag',
    'is_fallback',
    'safety_blocked',
    'card_count',
    'turn_number',
    'end_reason',
    'domain',
    'tool_slug',
    'has_context',
    'is_internal',
]);

/**
 * Strips any non-whitelisted key (defends against accidental PII / query / medical text logging).
 * Caps string values to 64 chars.
 */
export function sanitizeAssistantAnalyticsMeta(
    raw: Record<string, unknown>,
    userId?: string | null
): Record<string, string | number | boolean> {
    const clean: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(raw || {})) {
        if (!ALLOWED_META_KEYS.has(k as keyof AssistantAnalyticsMeta)) continue;
        if (typeof v === 'boolean' || typeof v === 'number') {
            clean[k] = v;
        } else if (typeof v === 'string' && v.trim()) {
            clean[k] = v.trim().slice(0, 64);
        }
    }
    if (isInternalUserId(userId)) {
        clean.is_internal = true;
    }
    return clean;
}

export async function logAssistantAnalyticsEvent(params: {
    event: AssistantAnalyticsEventName;
    userId?: string | null;
    sessionId?: string;
    source: 'telegram_bot' | 'portal';
    path?: string;
    meta?: AssistantAnalyticsMeta & Record<string, unknown>;
}): Promise<void> {
    try {
        const cleanMeta = sanitizeAssistantAnalyticsMeta(params.meta || {}, params.userId);
        await prisma.analyticsEvent.create({
            data: {
                event: params.event,
                user_id: params.userId || null,
                session_id: params.sessionId || (params.userId ? `ast_${params.userId}` : 'ast_anon'),
                source: params.source,
                path: params.path || null,
                meta: cleanMeta,
            },
        });
    } catch (e: any) {
        // Analytics must never break assistant responses
        console.warn(`[ASSISTANT_ANALYTICS] failed to log ${params.event}:`, e?.message || e);
    }
}
