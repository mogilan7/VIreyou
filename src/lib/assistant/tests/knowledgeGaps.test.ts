import { describe, it, expect } from 'vitest';
import {
    stripPiiFromGapText,
    normalizeGapQuestion,
    classifyGapCandidate,
    isDuplicateGapQuestion,
    formatWeeklyKnowledgeGapDigest,
} from '../knowledgeGaps';

describe('UX-003.5 Knowledge Gap Workflow (PII stripping, dedup, medical separation, digest)', () => {
    it('strips emails, phones, @handles, and names before storage', () => {
        const clean = stripPiiFromGapText('Меня зовут Иван, почта ivan@test.ru, тел +7 999 123-45-67, @ivan_tg — сколько пить магния?');
        expect(clean).not.toContain('Иван');
        expect(clean).not.toContain('ivan@test.ru');
        expect(clean).not.toContain('999 123-45-67');
        expect(clean).not.toContain('@ivan_tg');
        expect(clean).toContain('сколько пить магния');
    });

    it('separates out-of-scope medical/prescribing queries from genuine scientific lifestyle gaps', () => {
        const med = classifyGapCandidate('Помоги мне подобрать препарат для лечения грибка на ногах', 'ru');
        expect(med.loggable).toBe(false);
        if (!med.loggable) expect(med.reason).toBe('medical_boundary');

        const crisis = classifyGapCandidate('Сильная боль в груди, отдаёт в руку', 'ru');
        expect(crisis.loggable).toBe(false);
        if (!crisis.loggable) expect(crisis.reason).toBe('crisis_red_flag');

        const sci = classifyGapCandidate('Как влияет креатин на восстановление мышц после 50 лет?', 'ru');
        expect(sci.loggable).toBe(true);
    });

    it('deduplicates near-identical questions regardless of case, ё/е, or punctuation', () => {
        const k = normalizeGapQuestion('Как влияет приём креатина на сон?');
        expect(isDuplicateGapQuestion(k, ['как влияет прием креатина на сон'])).toBe(true);
        expect(isDuplicateGapQuestion(k, ['Сколько белка нужно в день?'])).toBe(false);
    });

    it('generates an anonymized KB-001 weekly digest without PII and explicitly noting no auto-publish', () => {
        const digest = formatWeeklyKnowledgeGapDigest([
            { id: '1', question: 'Как влияет креатин? Почта a@b.ru', domain: 'movement_muscle', lang: 'ru', status: 'new', created_at: new Date() },
            { id: '2', question: 'как влияет креатин почта c@d.ru', domain: 'movement_muscle', lang: 'ru', status: 'new', created_at: new Date() },
            { id: '3', question: 'Already closed topic', domain: 'sleep', lang: 'ru', status: 'resolved', created_at: new Date() },
        ]);
        expect(digest).toContain('KB-001');
        expect(digest).toContain('НЕ публикуются автоматически');
        expect(digest).not.toContain('a@b.ru');
        expect(digest).not.toContain('Already closed topic');
        expect(digest).toContain('movement_muscle');
    });
});
