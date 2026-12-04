/**
 * UX-003.3 — Two-button Assistant Feedback with separated scientific-accuracy taxonomy.
 *
 * Pure, dependency-free logic (zero DB migration: encodes structured value in `AssistantMessage.feedback`).
 * Note: a positive user rating (`helpful`) measures subjective usefulness ONLY — it is NEVER scientific verification.
 */

export type FeedbackRating = 'helpful' | 'not_helpful';

export type NegativeFeedbackReason =
    | 'unanswered'
    | 'too_complex'
    | 'not_specific'
    | 'scientific_inaccuracy'
    | 'other';

export type FeedbackDimension = 'usefulness' | 'scientific_accuracy';

export interface ParsedFeedback {
    rating: FeedbackRating;
    reason: NegativeFeedbackReason | null;
    dimension: FeedbackDimension;
    isScientificFlag: boolean;
}

export const NEGATIVE_FEEDBACK_REASONS: ReadonlyArray<{
    code: NegativeFeedbackReason;
    dimension: FeedbackDimension;
    ru: string;
    en: string;
}> = [
    { code: 'unanswered', dimension: 'usefulness', ru: 'Не ответил на вопрос', en: "Didn't answer the question" },
    { code: 'too_complex', dimension: 'usefulness', ru: 'Слишком сложно', en: 'Too complex' },
    { code: 'not_specific', dimension: 'usefulness', ru: 'Недостаточно конкретно', en: 'Not specific enough' },
    { code: 'scientific_inaccuracy', dimension: 'scientific_accuracy', ru: 'Возможная научная неточность', en: 'Possible scientific inaccuracy' },
    { code: 'other', dimension: 'usefulness', ru: 'Другая причина', en: 'Other reason' },
];

const REASON_SET = new Set<string>(NEGATIVE_FEEDBACK_REASONS.map((r) => r.code));

export function isValidNegativeReason(code: string): code is NegativeFeedbackReason {
    return REASON_SET.has(code);
}

export function encodeFeedback(rating: FeedbackRating, reason?: NegativeFeedbackReason | null): string {
    if (rating === 'helpful') return 'helpful';
    if (reason && isValidNegativeReason(reason)) return `not_helpful:${reason}`;
    return 'not_helpful';
}

export function parseFeedback(raw: string | null | undefined): ParsedFeedback | null {
    if (!raw) return null;
    const s = String(raw).trim();
    if (s === 'helpful') {
        return { rating: 'helpful', reason: null, dimension: 'usefulness', isScientificFlag: false };
    }
    if (s === 'inaccurate') {
        // Legacy UX-001/DEV-002 value
        return { rating: 'not_helpful', reason: 'scientific_inaccuracy', dimension: 'scientific_accuracy', isScientificFlag: true };
    }
    if (s === 'not_helpful') {
        return { rating: 'not_helpful', reason: null, dimension: 'usefulness', isScientificFlag: false };
    }
    if (s.startsWith('not_helpful:')) {
        const code = s.slice('not_helpful:'.length);
        const reason = isValidNegativeReason(code) ? code : 'other';
        const isScientificFlag = reason === 'scientific_inaccuracy';
        return {
            rating: 'not_helpful',
            reason,
            dimension: isScientificFlag ? 'scientific_accuracy' : 'usefulness',
            isScientificFlag,
        };
    }
    return null;
}

/** True when repeating the exact same rating+reason (idempotent no-op). Updating rating/reason returns false. */
export function isFeedbackDuplicate(existingRaw: string | null | undefined, nextEncoded: string): boolean {
    return (existingRaw || '').trim() === nextEncoded.trim();
}

export const FEEDBACK_TEXTS = {
    ru: {
        helpfulBtn: '👍 Полезно',
        helpfulSelectedBtn: '👍 Полезно ✓',
        notHelpfulBtn: '👎 Не помогло',
        notHelpfulSelectedBtn: '👎 Не помогло ✓',
        askReason: 'Спасибо за оценку! Подскажите, что именно пошло не так? (можно выбрать причину ниже):',
        savedHelpful: 'Спасибо! Оценка «Полезно» сохранена 💛',
        savedNotHelpful: 'Спасибо за обратную связь! Ваша оценка сохранена 💛',
        savedScientific: 'Спасибо! Отметка о возможной научной неточности зафиксирована отдельно для проверки базы знаний 💛',
        alreadySaved: 'Эта оценка уже сохранена ✓',
        updatedNotice: 'Оценка обновлена ✓',
        forbidden: 'Нельзя оценить чужое или устаревшее сообщение.',
        skipBtn: 'Пропустить',
    },
    en: {
        helpfulBtn: '👍 Helpful',
        helpfulSelectedBtn: '👍 Helpful ✓',
        notHelpfulBtn: '👎 Not helpful',
        notHelpfulSelectedBtn: '👎 Not helpful ✓',
        askReason: 'Thanks for your feedback! What went wrong? (optional — pick a reason below):',
        savedHelpful: 'Thank you! “Helpful” rating saved 💛',
        savedNotHelpful: 'Thank you for your feedback! Rating saved 💛',
        savedScientific: 'Thank you! The possible scientific inaccuracy flag has been recorded separately for knowledge-base review 💛',
        alreadySaved: 'This rating is already saved ✓',
        updatedNotice: 'Rating updated ✓',
        forbidden: 'Cannot rate another user’s or expired message.',
        skipBtn: 'Skip',
    },
} as const;

export interface InlineButtonSpec {
    text: string;
    callback_data: string;
}

export function buildAnswerActionRows(params: {
    messageId?: string | null;
    lang: 'ru' | 'en';
    showSources: boolean;
    sourcesLabel: string;
    exitLabel: string;
    currentFeedback?: string | null;
}): InlineButtonSpec[][] {
    const rows: InlineButtonSpec[][] = [];
    const t = FEEDBACK_TEXTS[params.lang];
    const parsed = parseFeedback(params.currentFeedback);

    if (params.showSources && params.messageId) {
        rows.push([{ text: params.sourcesLabel, callback_data: `ast_details_${params.messageId}` }]);
    }
    if (params.messageId) {
        rows.push([
            {
                text: parsed?.rating === 'helpful' ? t.helpfulSelectedBtn : t.helpfulBtn,
                callback_data: `ast_fb_up:${params.messageId}`,
            },
            {
                text: parsed?.rating === 'not_helpful' ? t.notHelpfulSelectedBtn : t.notHelpfulBtn,
                callback_data: `ast_fb_down:${params.messageId}`,
            },
        ]);
    }
    rows.push([{ text: params.exitLabel, callback_data: 'ast_exit' }]);
    return rows;
}

export function buildNegativeReasonRows(messageId: string, lang: 'ru' | 'en'): InlineButtonSpec[][] {
    const rows: InlineButtonSpec[][] = NEGATIVE_FEEDBACK_REASONS.map((r) => [
        { text: lang === 'en' ? r.en : r.ru, callback_data: `ast_fb_r:${r.code}:${messageId}` },
    ]);
    rows.push([{ text: FEEDBACK_TEXTS[lang].skipBtn, callback_data: `ast_fb_skip:${messageId}` }]);
    return rows;
}
