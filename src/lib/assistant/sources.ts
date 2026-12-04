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

function extractRelatedTools(cards: ScientificSourceCard[]): string[] {
    const seen = new Set<string>();
    const items: string[] = [];
    for (const c of cards) {
        const raw = (c.related_content || '').trim();
        if (!raw) continue;
        // Split by newline or semicolon if multiple entries exist
        for (const chunk of raw.split(/\n|;/).map((s) => s.trim()).filter(Boolean)) {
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
    relatedTools: string[];
}

/**
 * Builds DB-backed structured sources for the Portal Assistant UI (A03).
 * Strictly reuses isSafeHref / extractDoi / formatEvidenceLevel — never trusts model-generated URLs.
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

        const tools: string[] = [];
        const rawRel = (c.related_content || '').trim();
        if (rawRel) {
            for (const chunk of rawRel.split(/\n|;/).map((s) => s.trim()).filter(Boolean)) {
                tools.push(chunk);
            }
        }

        out.push({
            id: c.id,
            title: title || safeUrl || c.id,
            year: typeof c.source_year === 'number' ? c.source_year : null,
            url: safeUrl,
            doi: extractDoi(safeUrl),
            evidenceLevel: formatEvidenceLevel(c.evidence_level, lang),
            limitations: (c.contraindications || '').trim() || null,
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

