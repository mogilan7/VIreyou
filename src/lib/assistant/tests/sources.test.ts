import { describe, it, expect } from 'vitest';
import {
    canShowScientificSources,
    renderScientificSourcesHtml,
    SOURCES_BUTTON_LABEL,
} from '../sources';

describe('UX-003.4 Scientific Sources 3-category presentation', () => {
    it('renames button to Научные источники / Scientific sources', () => {
        expect(SOURCES_BUTTON_LABEL.ru).toBe('📚 Научные источники');
        expect(SOURCES_BUTTON_LABEL.en).toBe('📚 Scientific sources');
    });

    it('strictly forbids showing sources on fallback, red-flag safety STOP, or empty usedCardIds', () => {
        expect(canShowScientificSources({ isFallback: true, usedCardIds: ['c1'], messageId: 'm1' })).toBe(false);
        expect(canShowScientificSources({ isFallback: false, redFlagCategory: 'CHEST_PAIN', usedCardIds: ['c1'], messageId: 'm1' })).toBe(false);
        expect(canShowScientificSources({ isFallback: false, usedCardIds: [], messageId: 'm1' })).toBe(false);
        expect(canShowScientificSources({ isFallback: false, usedCardIds: ['c1'], messageId: null })).toBe(false);
        expect(canShowScientificSources({ isFallback: false, usedCardIds: ['c1'], messageId: 'm1' })).toBe(true);
    });

    it('renders all 3 separated categories with title, year, verified DOI, limitations, and VIReYou tools', () => {
        const html = renderScientificSourcesHtml({
            lang: 'ru',
            directCards: [
                {
                    id: 'sci_nutrition_protein_003',
                    source_title: 'Moore et al. — Protein Ingestion to Stimulate Myofibrillar Protein Synthesis',
                    source_year: 2015,
                    source_url: 'https://doi.org/10.1093/gerona/glu103',
                    evidence_level: 'studies',
                    contraindications: 'При ХБП 3–5 стадии требуется согласование нормы белка с нефрологом.',
                    related_content: '[Калькулятор «Белковый щит»](https://vireyou.com/ru/diagnostics/protein)',
                },
            ],
            additionalCards: [
                {
                    id: 'sci_nutrition_protein_002',
                    source_title: 'PROT-AGE Study Group Consensus',
                    source_year: 2013,
                    source_url: 'https://doi.org/10.1016/j.jamda.2013.05.021',
                    evidence_level: 'guideline',
                },
            ],
        });

        expect(html).toContain('1. Исследования, непосредственно использованные в ответе');
        expect(html).toContain('Moore et al.');
        expect(html).toContain('(2015)');
        expect(html).toContain('DOI: 10.1093/gerona/glu103');
        expect(html).toContain('Ограничения применимости: При ХБП 3–5 стадии');
        expect(html).toContain('2. Дополнительные научные материалы');
        expect(html).toContain('PROT-AGE Study Group Consensus');
        expect(html).toContain('3. Связанные калькуляторы, статьи и видео VIReYou');
        expect(html).toContain('https://vireyou.com/ru/diagnostics/protein');
    });

    it('blocks unsafe javascript: URLs and never fabricates a DOI when source_url is absent', () => {
        const html = renderScientificSourcesHtml({
            lang: 'en',
            directCards: [
                {
                    id: 'c_no_url',
                    source_title: 'Evidence Summary Without Link',
                    source_url: 'javascript:alert(1)',
                    source_year: 2024,
                },
            ],
        });
        expect(html).toContain('Evidence Summary Without Link');
        expect(html).not.toContain('javascript:');
        expect(html).not.toContain('DOI:');
    });
});
