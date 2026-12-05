/**
 * UX-003.4 — Scientific Sources 3-Category Presentation.
 *
 * Categories:
 *   1. Studies directly used in the answer (`directCards` — strictly cards in `AssistantMessage.used_card_ids`)
 *   2. Additional scientific materials (`additionalCards` — explicitly labeled supplementary; NEVER presented as direct proof)
 *   3. Related VIReYou calculators, articles & videos (extracted from `related_content`)
 *
 * Safety & Scientific Integrity Invariants:
 *   - NEVER fabricate DOI or links; validate every URL with `isSafeHref` (HTTPS/relative only, no javascript:/data:).
 *   - Show available title, authors/citation, year (`source_year`), verified DOI/link, evidence level, and limitations (`contraindications`).
 *   - NEVER show sources on refusal, safety STOP, or fallback (`canShowScientificSources` guard).
 */
import { escapeHtml, formatEvidenceLevel } from './config';
import { isSafeHref } from './safeLink';

export interface ScientificSourceCard {
    id: string;
    source_title?: string | null;
    source_url?: string | null;
    source_year?: number | null;
    evidence_level?: string | null;
    contraindications?: string | null;
    related_content?: string | null;
}

export const SOURCES_BUTTON_LABEL = {
    ru: '📚 Научные источники',
    en: '📚 Scientific sources',
} as const;

export function canShowScientificSources(params: {
    isFallback?: boolean;
    redFlagCategory?: string | null;
    usedCardIds?: string[] | null;
    messageId?: string | null;
}): boolean {
    if (params.isFallback) return false;
    if (params.redFlagCategory) return false;
    if (!params.messageId) return false;
    return Array.isArray(params.usedCardIds) && params.usedCardIds.length > 0;
}

function extractDoi(url?: string | null): string | null {
    if (!url) return null;
    const m = url.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
    return m ? m[0].replace(/[.,;)]+$/, '') : null;
}

function formatSingleStudy(card: ScientificSourceCard, lang: 'ru' | 'en'): string | null {
    const title = (card.source_title || '').trim();
    const rawUrl = (card.source_url || '').trim();
    const safeUrl = rawUrl && isSafeHref(rawUrl) ? rawUrl : null;
    if (!title && !safeUrl) return null;

    const lines: string[] = [];
    const levelLabel = formatEvidenceLevel(card.evidence_level, lang);
    const yearStr = card.source_year ? ` (${card.source_year})` : '';
    const titleHtml = title ? `<b>${escapeHtml(title)}</b>${escapeHtml(yearStr)}` : `<b>${escapeHtml(safeUrl || '')}</b>`;
    lines.push(`• ${titleHtml}${levelLabel ? ` — <i>${escapeHtml(levelLabel)}</i>` : ''}`);

    if (safeUrl) {
        const doi = extractDoi(safeUrl);
        const linkText = doi ? `DOI: ${escapeHtml(doi)}` : (lang === 'en' ? 'Verified link' : 'Проверенная ссылка');
        lines.push(`  🔗 <a href="${escapeHtml(safeUrl)}">${linkText}</a>`);
    }

    const limits = (card.contraindications || '').trim();
    if (limits) {
        const prefix = lang === 'en' ? 'Limitations / applicability' : 'Ограничения применимости';
        lines.push(`  ⚠️ <i>${prefix}: ${escapeHtml(limits)}</i>`);
    }

    return lines.join('\n');
}

/**
 * Splits related_content compatibly with both legacy newline/semicolon strings
 * and `import-knowledge-cards.ts` comma-space joined entries (R12), without changing DB format.
 */
export function splitRelatedContent(raw?: string | null): string[] {
    const trimmed = (raw || '').trim();
    if (!trimmed) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    // Split by newline/semicolon, OR by comma followed by a markdown link / URL / relative path
    const chunks = trimmed
        .split(/\n|;|,\s*(?=\[|https?:\/\/|\/)/)
        .map((s) => s.trim())
        .filter(Boolean);
    for (const chunk of chunks) {
        if (seen.has(chunk)) continue;
        seen.add(chunk);
        out.push(chunk);
    }
    return out;
}

function extractRelatedTools(cards: ScientificSourceCard[]): string[] {
    const seen = new Set<string>();
    const items: string[] = [];
    for (const c of cards) {
        for (const chunk of splitRelatedContent(c.related_content)) {
            if (seen.has(chunk)) continue;
            seen.add(chunk);
            // Format markdown links [Label](url) safely
            const formatted = chunk.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, url) => {
                const u = String(url).trim();
                return isSafeHref(u)
                    ? `<a href="${escapeHtml(u)}">${escapeHtml(label)}</a>`
                    : escapeHtml(label);
            });
            // If raw chunk didn't have markdown link, still escape HTML
            const safeLine = formatted === chunk ? escapeHtml(chunk) : formatted;
            items.push(`• ${safeLine}`);
        }
    }
    return items;
}

export interface VerifiedPortalSource {
    id: string;
    title: string;
    year: number | null;
    url: string | null;
    doi: string | null;
    evidenceLevel: string;
    limitations: string | null;
    assistantClinicalNote: string | null;
    relatedTools: string[];
}

export interface VerifiedToolLink {
    slug: string;
    label: string;
    href: string;
}

/**
 * R06 + R12: Verifies that a cited KnowledgeCard is substantively grounded in the visible answer
 * (replacing brittle character-for-character verbatim line matching that caused R01 duplication
 * and dropped PROT-AGE / water sources). Never auto-attaches cards not present in usedCardIds.
 */
export function doesAnswerGroundCard(
    answerText: string,
    card: { id: string; claim: string; source_title?: string | null; source_year?: number | null }
): boolean {
    if (!answerText || !card?.claim) return false;
    const normAnswer = answerText
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[*_`~#>[\]()]/g, ' ')
        .replace(/\s+/g, ' ');
    const normClaim = card.claim
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^\p{L}\p{N}.,–—-]/gu, ' ')
        .replace(/\s+/g, ' ');

    // 1. Check distinctive study/organization anchors from source_title or claim (e.g. PROT-AGE, EFSA, Valtin, Moore, EWGSOP2, PURE, DO-HEALTH)
    const namedAnchors: string[] = [];
    const sourceTitle = (card.source_title || '').toLowerCase().replace(/ё/g, 'е');
    for (const token of ['prot-age', 'efsa', 'ewgsop2', 'sarc-f', 'do-health', 'pure', 'who', 'воз', 'valtin', 'валтин', 'moore', 'мур', 'bauer', 'бауэр', 'armstrong', 'армстронг', 'kenney', 'кенни', 'morton', 'мортон', 'belsky', 'shen', 'hilditch', 'balban', 'kim', 'geleijnse', 'shah', 'monnier', 'verzijl']) {
        if (sourceTitle.includes(token) || normClaim.includes(token)) {
            namedAnchors.push(token);
        }
    }
    if (namedAnchors.some((a) => normAnswer.includes(a))) {
        return true;
    }

    // 2. Check quantitative figures from claim (e.g. 0,8 / 1,0 / 1,2 / 0,24 / 0,40 / 150 / 8)
    const claimNums = Array.from(new Set((normClaim.match(/\d+(?:[.,]\d+)?/g) || []).filter((n) => n.length >= 2 || n === '8')));
    const matchedNums = claimNums.filter((n) => normAnswer.includes(n) || normAnswer.includes(n.replace(',', '.')));
    if (matchedNums.length >= 2) {
        return true;
    }

    // 3. Fallback: substantive Russian/English content stems (>= 5 chars) from claim
    const stopWords = new Set(['чтобы', 'также', 'более', 'менее', 'около', 'после', 'перед', 'между', 'через', 'может', 'нужно', 'должен', 'людей', 'человек', 'организм', 'организма', 'данные', 'исследование', 'исследований', 'рекомендации', 'рекомендует']);
    const claimTokens = Array.from(
        new Set(
            normClaim
                .split(/\s+/)
                .map((w) => w.replace(/^[.,–—-]+|[.,–—-]+$/g, ''))
                .filter((w) => w.length >= 5 && !stopWords.has(w))
                .map((w) => w.slice(0, 6))
        )
    );
    const hits = claimTokens.filter((stem) => normAnswer.includes(stem));
    return hits.length >= 3 || (matchedNums.length >= 1 && hits.length >= 2);
}

/**
 * R04: Builds server-verified localized VIReYou calculator links when referenced in the answer or cards.
 */
export function buildVerifiedToolLinks(
    answerText: string,
    usedCardIds: string[],
    lang: 'ru' | 'en' = 'ru'
): VerifiedToolLink[] {
    const lower = (answerText || '').toLowerCase().replace(/ё/g, 'е');
    const links: VerifiedToolLink[] = [];
    const add = (slug: string, label: string, href: string) => {
        if (isSafeHref(href) && !links.some((l) => l.slug === slug)) {
            links.push({ slug, label, href });
        }
    };

    if (
        lower.includes('белковый щит') ||
        lower.includes('белкового щита') ||
        lower.includes('protein shield') ||
        usedCardIds.includes('sci_nutrition_protein_002')
    ) {
        add(
            'protein',
            lang === 'en' ? 'Open Protein Shield Calculator' : 'Открыть калькулятор «Белковый щит»',
            `/${lang}/diagnostics/protein`
        );
    }
    if (
        lower.includes('калькулятор воды') ||
        lower.includes('water calculator')
    ) {
        add(
            'water',
            lang === 'en' ? 'Open Water Calculator' : 'Открыть калькулятор воды',
            `/${lang}/diagnostics/water`
        );
    }
    return links;
}

/**
 * Builds DB-backed structured sources for the Portal Assistant UI (A03 + R03).
 * Strictly reuses isSafeHref / extractDoi / formatEvidenceLevel — never trusts model-generated URLs.
 * Separates original publication limitations from VIReYou's stricter assistant-level CKD safety rule (R03).
 */
export function buildVerifiedPortalSources(
    cards: ScientificSourceCard[],
    lang: 'ru' | 'en' = 'ru'
): VerifiedPortalSource[] {
    const out: VerifiedPortalSource[] = [];
    const seen = new Set<string>();
    for (const c of cards) {
        if (!c?.id || seen.has(c.id)) continue;
        seen.add(c.id);
        const title = (c.source_title || '').trim();
        const rawUrl = (c.source_url || '').trim();
        const safeUrl = rawUrl && isSafeHref(rawUrl) ? rawUrl : null;
        if (!title && !safeUrl) continue;

        const tools = splitRelatedContent(c.related_content);
        const limitations = (c.contraindications || '').trim() || null;

        // R03: Separate assistant-level clinical note when a card mentions kidney/eGFR limitations
        // without altering the original publication card text in DB.
        const mentionsRenal = Boolean(
            c.id === 'sci_nutrition_protein_002' ||
            (limitations && /поч[е]?к|рскф|скф|kidney|renal|egfr/i.test(limitations))
        );
        const assistantClinicalNote = mentionsRenal
            ? (lang === 'en'
                ? 'VIReYou assistant safety rule: for any stage of CKD (G1–G5), dialysis, unknown stage, or CKD with sarcopenia, individual protein targets must be determined by a nephrologist/physician.'
                : 'Ограничение ассистента VIReYou: при любой стадии ХБП (G1–G5), диализе, неизвестной стадии или сочетании ХБП с саркопенией индивидуальная норма белка определяется только врачом/нефрологом.')
            : null;

        out.push({
            id: c.id,
            title: title || safeUrl || c.id,
            year: typeof c.source_year === 'number' ? c.source_year : null,
            url: safeUrl,
            doi: extractDoi(safeUrl),
            evidenceLevel: formatEvidenceLevel(c.evidence_level, lang),
            limitations,
            assistantClinicalNote,
            relatedTools: tools,
        });
    }
    return out;
}

export function renderScientificSourcesHtml(params: {
    directCards: ScientificSourceCard[];
    additionalCards?: ScientificSourceCard[];
    lang?: 'ru' | 'en';
}): string {
    const lang = params.lang === 'en' ? 'en' : 'ru';
    const directIds = new Set(params.directCards.map((c) => c.id));
    // Never duplicate a direct card in additionalCards
    const additionalCards = (params.additionalCards || []).filter((c) => !directIds.has(c.id));

    const directItems = params.directCards
        .map((c) => formatSingleStudy(c, lang))
        .filter((x): x is string => Boolean(x));

    const additionalItems = additionalCards
        .map((c) => formatSingleStudy(c, lang))
        .filter((x): x is string => Boolean(x));

    const relatedTools = extractRelatedTools([...params.directCards, ...additionalCards]);

    if (directItems.length === 0 && additionalItems.length === 0 && relatedTools.length === 0) {
        return lang === 'en'
            ? 'No verified scientific sources are attached to this answer.'
            : 'К этому ответу не прикреплены проверенные научные источники.';
    }

    const sections: string[] = [];

    if (directItems.length > 0) {
        const h1 = lang === 'en'
            ? '<b>1. Studies directly used in this answer</b>'
            : '<b>1. Исследования, непосредственно использованные в ответе</b>';
        sections.push(`${h1}\n${directItems.join('\n\n')}`);
    }

    if (additionalItems.length > 0) {
        const h2 = lang === 'en'
            ? '<b>2. Additional scientific materials</b> <i>(supplementary, not directly cited above)</i>'
            : '<b>2. Дополнительные научные материалы</b> <i>(справочно, не использованы напрямую в ответе)</i>';
        sections.push(`${h2}\n${additionalItems.join('\n\n')}`);
    }

    if (relatedTools.length > 0) {
        const h3 = lang === 'en'
            ? '<b>3. Related VIReYou calculators, articles &amp; videos</b>'
            : '<b>3. Связанные калькуляторы, статьи и видео VIReYou</b>';
        sections.push(`${h3}\n${relatedTools.join('\n')}`);
    }

    return sections.join('\n\n──────────\n\n');
}

