import { describe, it, expect } from 'vitest';
import {
    encodeFeedback,
    parseFeedback,
    isFeedbackDuplicate,
    buildAnswerActionRows,
    buildNegativeReasonRows,
    NEGATIVE_FEEDBACK_REASONS,
} from '../feedback';
import { sanitizeAssistantAnalyticsMeta, ASSISTANT_ANALYTICS_EVENTS } from '../analytics';

describe('UX-003.3 Assistant Feedback taxonomy, idempotency, and scientific separation', () => {
    it('defines all 5 required negative reasons and separates scientific_inaccuracy from usefulness', () => {
        expect(NEGATIVE_FEEDBACK_REASONS).toHaveLength(5);
        const sci = NEGATIVE_FEEDBACK_REASONS.find((r) => r.code === 'scientific_inaccuracy');
        expect(sci?.dimension).toBe('scientific_accuracy');
        const others = NEGATIVE_FEEDBACK_REASONS.filter((r) => r.code !== 'scientific_inaccuracy');
        expect(others.every((r) => r.dimension === 'usefulness')).toBe(true);
    });

    it('encodes, parses, and supports updating rating cleanly without duplicating records', () => {
        const up = encodeFeedback('helpful');
        expect(up).toBe('helpful');
        expect(parseFeedback(up)).toEqual({
            rating: 'helpful',
            reason: null,
            dimension: 'usefulness',
            isScientificFlag: false,
        });

        const sci = encodeFeedback('not_helpful', 'scientific_inaccuracy');
        expect(sci).toBe('not_helpful:scientific_inaccuracy');
        expect(parseFeedback(sci)).toEqual({
            rating: 'not_helpful',
            reason: 'scientific_inaccuracy',
            dimension: 'scientific_accuracy',
            isScientificFlag: true,
        });

        // Legacy compatibility
        expect(parseFeedback('inaccurate')?.isScientificFlag).toBe(true);

        // Idempotency vs update
        expect(isFeedbackDuplicate('helpful', 'helpful')).toBe(true);
        expect(isFeedbackDuplicate('helpful', 'not_helpful')).toBe(false);
        expect(isFeedbackDuplicate('not_helpful:scientific_inaccuracy', 'not_helpful:scientific_inaccuracy')).toBe(true);
        expect(isFeedbackDuplicate('not_helpful', 'not_helpful:too_complex')).toBe(false);
    });

    it('builds inline keyboards with checkmarks reflecting selected rating and 5 reason buttons', () => {
        const rowsInit = buildAnswerActionRows({
            messageId: 'm1',
            lang: 'ru',
            showSources: true,
            sourcesLabel: '📚 Научные источники',
            exitLabel: '🚪 Выйти в дневник',
        });
        expect(rowsInit[0][0].text).toBe('📚 Научные источники');
        expect(rowsInit[1].map((b) => b.text)).toEqual(['👍 Полезно', '👎 Не помогло']);
        expect(rowsInit[2][0].callback_data).toBe('ast_exit');

        const rowsUp = buildAnswerActionRows({
            messageId: 'm1',
            lang: 'ru',
            showSources: false,
            sourcesLabel: '📚 Научные источники',
            exitLabel: '🚪 Выйти в дневник',
            currentFeedback: 'helpful',
        });
        expect(rowsUp[0].map((b) => b.text)).toEqual(['👍 Полезно ✓', '👎 Не помогло']);

        const reasonRows = buildNegativeReasonRows('m1', 'ru');
        expect(reasonRows).toHaveLength(6); // 5 reasons + Skip
        expect(reasonRows[3][0].callback_data).toBe('ast_fb_r:scientific_inaccuracy:m1');
    });
});

describe('UX-003 Section 7 Anonymized Assistant Analytics', () => {
    it('defines all 10 required assistant events', () => {
        expect(ASSISTANT_ANALYTICS_EVENTS).toHaveLength(10);
    });

    it('strips any PII, question text, answer text, or medical metrics from analytics metadata', () => {
        const clean = sanitizeAssistantAnalyticsMeta({
            channel: 'telegram',
            rating: 'not_helpful',
            reason_category: 'scientific_inaccuracy',
            is_scientific_flag: true,
            dimension: 'scientific_accuracy',
            // Forbidden PII / medical fields:
            question: 'У меня болит почка, сколько белка есть?',
            answer: 'Рекомендуем обратиться к врачу',
            transcript: 'голосовое сообщение',
            email: 'user@example.com',
            name: 'Иван',
            score: 58,
            interpretation: '50-65 г',
        });
        expect(clean).toEqual({
            channel: 'telegram',
            rating: 'not_helpful',
            reason_category: 'scientific_inaccuracy',
            is_scientific_flag: true,
            dimension: 'scientific_accuracy',
        });
        expect('question' in clean).toBe(false);
        expect('answer' in clean).toBe(false);
        expect('transcript' in clean).toBe(false);
        expect('email' in clean).toBe(false);
        expect('name' in clean).toBe(false);
        expect('score' in clean).toBe(false);
    });
});
