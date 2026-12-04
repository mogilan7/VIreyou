/**
 * UX-003.2 — Portal Assistant Calculator Context & Consent Helpers.
 *
 * Strictly enforces:
 *   - Explicit user consent before sharing calculator context with the LLM.
 *   - Transparent preview of exact anonymized fields (never name, email, Telegram ID, or URL/UTM params).
 *   - Server-side authoritative DB override when `resultId` is provided (client-supplied values are never trusted).
 */

export interface PortalCalculatorContext {
    testType: string;
    resultId?: string;
    score?: number | string;
    interpretation?: string;
    goal?: string;
    activity?: string;
    mealsPerDay?: number;
}

export interface PortalContextOptions {
    consentGiven: boolean;
    profileConsentGiven?: boolean;
    resultId?: string;
    calculatorSummary?: Omit<PortalCalculatorContext, 'resultId'>;
    enforceBetaCheck?: boolean;
    lang?: 'ru' | 'en';
}

export interface AuthoritativeResultRow {
    id: string;
    user_id: string;
    test_type: string;
    score: number | string | null;
    interpretation: string | null;
}

const TEST_LABELS: Record<string, { ru: string; en: string }> = {
    protein: { ru: 'Белковый щит (норма белка)', en: 'Protein Shield (protein target)' },
    water: { ru: 'Калькулятор воды', en: 'Water Calculator' },
    energy: { ru: 'Калькулятор калорий (TDEE)', en: 'Energy Calculator (TDEE)' },
    'bio-age': { ru: 'Биологический возраст', en: 'Biological Age' },
    'systemic-bio-age': { ru: 'Системный биовозраст', en: 'Systemic Biological Age' },
    insomnia: { ru: 'Индекс бессонницы', en: 'Insomnia Index' },
    circadian: { ru: 'Циркадные ритмы', en: 'Circadian Rhythm' },
    score: { ru: 'Риск ССЗ (SCORE)', en: 'Cardiovascular Risk (SCORE)' },
    'mini-cog': { ru: 'Когнитивный скрининг (Mini-Cog)', en: 'Cognitive Screening (Mini-Cog)' },
    'sarc-f': { ru: 'Скрининг саркопении (SARC-F)', en: 'Sarcopenia Screening (SARC-F)' },
};

export function getCalculatorDisplayName(testType: string, lang: 'ru' | 'en'): string {
    const key = String(testType || '').trim().toLowerCase();
    return TEST_LABELS[key]?.[lang] || key || (lang === 'en' ? 'Diagnostic result' : 'Результат диагностики');
}

function cleanVal(v: unknown, maxLen = 120): string {
    if (v === null || v === undefined) return '';
    return String(v)
        .replace(/[\u0000-\u001F\u007F\r\n\t]+/g, ' ')
        .replace(/[<>]/g, '')
        .trim()
        .slice(0, maxLen);
}

/**
 * Human-readable list of exact anonymized fields shown to the user before they grant consent.
 */
export function buildTransparentContextPreview(
    ctx: PortalCalculatorContext,
    lang: 'ru' | 'en'
): Array<{ label: string; value: string }> {
    const items: Array<{ label: string; value: string }> = [
        { label: lang === 'en' ? 'Calculator' : 'Калькулятор', value: getCalculatorDisplayName(ctx.testType, lang) },
    ];
    if (ctx.score !== undefined && ctx.score !== null && String(ctx.score).trim() !== '') {
        items.push({ label: lang === 'en' ? 'Result value' : 'Расчётное значение', value: cleanVal(ctx.score, 32) });
    }
    if (ctx.interpretation) {
        items.push({ label: lang === 'en' ? 'Summary' : 'Интерпретация', value: cleanVal(ctx.interpretation, 120) });
    }
    if (ctx.goal) {
        items.push({ label: lang === 'en' ? 'Goal' : 'Цель', value: cleanVal(ctx.goal, 48) });
    }
    if (ctx.activity) {
        items.push({ label: lang === 'en' ? 'Activity level' : 'Уровень активности', value: cleanVal(ctx.activity, 48) });
    }
    if (ctx.mealsPerDay) {
        items.push({ label: lang === 'en' ? 'Meals per day' : 'Приёмов пищи в день', value: String(ctx.mealsPerDay) });
    }
    return items;
}

/**
 * Builds the untrusted prompt context block ONLY when explicit consent is granted.
 * When `authoritativeDbRow` is supplied, its DB values strictly overwrite any client-provided score/interpretation.
 */
export function buildCalculatorContextBlock(params: {
    consentGiven: boolean;
    authoritativeDbRow?: AuthoritativeResultRow | null;
    clientSummary?: Omit<PortalCalculatorContext, 'resultId'> | null;
}): { block: string; isAuthoritative: boolean } {
    if (!params.consentGiven) {
        return { block: '', isAuthoritative: false };
    }

    if (params.authoritativeDbRow) {
        const r = params.authoritativeDbRow;
        const lines = [
            `<SAVED_RESULT_CONTEXT source="server_verified">`,
            `Тест: ${cleanVal(r.test_type, 64)}`,
            `Показатель: ${cleanVal(r.score, 32)}`,
            `Интерпретация: ${cleanVal(r.interpretation, 200)}`,
            `</SAVED_RESULT_CONTEXT>`,
        ];
        return { block: lines.join('\n'), isAuthoritative: true };
    }

    if (params.clientSummary && params.clientSummary.testType) {
        const c = params.clientSummary;
        const lines = [
            `<UNSAVED_CALCULATOR_CONTEXT source="client_unverified">`,
            `Тест: ${cleanVal(c.testType, 64)}`,
            c.score !== undefined ? `Значение: ${cleanVal(c.score, 32)}` : null,
            c.interpretation ? `Диапазон/описание: ${cleanVal(c.interpretation, 200)}` : null,
            c.goal ? `Цель: ${cleanVal(c.goal, 48)}` : null,
            c.activity ? `Активность: ${cleanVal(c.activity, 48)}` : null,
            c.mealsPerDay ? `Приёмов пищи: ${cleanVal(c.mealsPerDay, 8)}` : null,
            `</UNSAVED_CALCULATOR_CONTEXT>`,
        ].filter(Boolean);
        return { block: lines.join('\n'), isAuthoritative: false };
    }

    return { block: '', isAuthoritative: false };
}

