/**
 * UX-003.5 — Knowledge Gap Workflow (deduplication, PII stripping, medical-boundary separation).
 *
 * Zero DB migration: reuses existing `public.knowledge_gaps` (`status`: 'new' | 'triaged_kb001' | 'rejected_medical' | 'resolved').
 * Never auto-publishes scientific cards — hands off anonymized themes to KB-001 review.
 */
import { safetyGate } from './safety';

export type GapCandidateClassification =
    | { loggable: true; sanitizedQuestion: string; normalizedKey: string }
    | { loggable: false; reason: 'empty' | 'medical_boundary' | 'crisis_red_flag' };

/**
 * Strips emails, phone numbers, Telegram handles, and personal names/identifiers before storing a KnowledgeGap.
 */
export function stripPiiFromGapText(text: string): string {
    return String(text || '')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
        .replace(/(?:^|\s)@[a-z0-9_]{3,}/gi, ' [handle]')
        .replace(/(?:\+?\d[\d\s\-()]{7,}\d)/g, '[phone]')
        .replace(/(?:меня\s+зовут|моё\s+имя|мое\s+имя|my\s+name\s+is)\s+[А-ЯЁA-Z][а-яёa-z\-]{1,30}/gi, '[name]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 400);
}

/**
 * Canonical normalized key for deduplicating near-identical gap questions.
 */
export function normalizeGapQuestion(text: string): string {
    return stripPiiFromGapText(text)
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Separates genuine scientific lifestyle gaps from out-of-scope medical/prescribing/crisis queries.
 * Medical requests that the assistant must NOT handle are NEVER logged into `knowledge_gaps`.
 */
export function classifyGapCandidate(rawQuestion: string, lang: 'ru' | 'en' = 'ru'): GapCandidateClassification {
    const sanitized = stripPiiFromGapText(rawQuestion);
    const normalizedKey = normalizeGapQuestion(sanitized);
    if (normalizedKey.length < 5) {
        return { loggable: false, reason: 'empty' };
    }

    const gate = safetyGate({ userText: sanitized, user: { lang } });
    if (gate.block) {
        if (gate.emergencyNumber || gate.reason === 'SELF_HARM') {
            return { loggable: false, reason: 'crisis_red_flag' };
        }
        return { loggable: false, reason: 'medical_boundary' };
    }

    return { loggable: true, sanitizedQuestion: sanitized, normalizedKey };
}

/**
 * True if an existing open gap question matches the candidate (normalized equality).
 */
export function isDuplicateGapQuestion(candidateNormalizedKey: string, existingQuestions: string[]): boolean {
    if (!candidateNormalizedKey) return false;
    return existingQuestions.some((q) => normalizeGapQuestion(q) === candidateNormalizedKey);
}

export interface GapDigestRow {
    id: string;
    question: string;
    domain: string | null;
    lang: string;
    status: string;
    created_at: Date;
}

/**
 * Formats an anonymized weekly digest of open knowledge gaps for KB-001 review (zero PII, zero user IDs).
 */
export function formatWeeklyKnowledgeGapDigest(rows: GapDigestRow[]): string {
    const open = rows.filter((r) => r.status === 'new' || r.status === 'triaged_kb001');
    if (open.length === 0) {
        return '📚 Еженедельный дайджест KB-001 (Knowledge Gaps): новых пробелов за период нет.';
    }

    const byDomain = new Map<string, string[]>();
    const seen = new Set<string>();

    for (const r of open) {
        const lang: 'ru' | 'en' = r.lang === 'en' ? 'en' : 'ru';
        const classified = classifyGapCandidate(r.question, lang);
        if (!classified.loggable) continue; // exclude historical medical-boundary / crisis rows from KB-001 digest
        const clean = classified.sanitizedQuestion;
        const key = classified.normalizedKey;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const dom = r.domain || 'general';
        if (!byDomain.has(dom)) byDomain.set(dom, []);
        byDomain.get(dom)!.push(clean);
    }

    const lines: string[] = [
        `📚 Еженедельный обезличенный дайджест Knowledge Gaps (KB-001)`,
        `Всего открытых записей: ${open.length} (уникальных тем: ${seen.size})`,
        `⚠️ Карточки НЕ публикуются автоматически — требуется научная проверка KB-001.`,
        '',
    ];

    for (const [dom, items] of byDomain.entries()) {
        lines.push(`• Домен [${dom}] (${items.length}):`);
        for (const item of items.slice(0, 10)) {
            lines.push(`  - ${item}`);
        }
    }

    return lines.join('\n');
}
