/**
 * Централизованный модуль нормализации и разбора маркетинговой атрибуции VIReYou.
 * Используется совместно порталом (Next.js middleware, API, клиент, auth) и Telegram-ботом.
 *
 * Гарантии:
 * 1. Единое соответствие опубликованных Instagram-ссылок:
 *    - https://vireyou.com/?utm_source=instagram&utm_medium=bio&utm_campaign=profile
 *    - https://t.me/vireyou_bot?start=ig_bio
 *    → utm_source = 'instagram', utm_medium = 'bio', utm_campaign = 'profile'
 * 2. Совместимость существующих yt_*, web_* и реферальных/сквадовых payload.
 * 3. Неизвестные payload не превращаются в произвольные маркетинговые utm_source.
 * 4. Чувствительные payload (email, base64-email, link_<uuid>, токены) никогда не попадают в аналитику.
 * 5. Deep links портал → бот сохраняют исходный utm_source (не заменяя instagram на web),
 *    укладываются в лимит Telegram 64 символа и допустимый алфавит [A-Za-z0-9_-].
 */

export const TELEGRAM_START_MAX_LENGTH = 64;
export const UTM_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface AttributionFields {
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    utm_content: string | null;
}

export type BotPayloadKind =
    | 'marketing'
    | 'portal_bridge'
    | 'referral'
    | 'squad'
    | 'link'
    | 'link_token'
    | 'marathon'
    | 'email_legacy'
    | 'internal_test'
    | 'unknown'
    | 'empty';

export interface ParsedBotPayload extends AttributionFields {
    rawPayload: string | null;
    safePayload: string | null; // Redacted if sensitive; safe to store in AnalyticsEvent.meta
    kind: BotPayloadKind;
    isMarketing: boolean;
    isSensitive: boolean;
    isInternalTest: boolean;
    viaPortal: boolean;
    portalEntry: string | null;
    refId: string | null;
    squadId: string | null;
    linkUserId: string | null;
    linkToken: string | null;
    legacyEmail: string | null;
}

const SOURCE_TO_SHORT: Record<string, string> = {
    instagram: 'ig',
    youtube: 'yt',
    telegram: 'tg',
    google: 'gg',
    facebook: 'fb',
    tiktok: 'tt',
    vk: 'vk',
    yandex: 'ya',
    web: 'web',
};

const SHORT_TO_SOURCE: Record<string, string> = {
    ig: 'instagram',
    insta: 'instagram',
    instagram: 'instagram',
    yt: 'youtube',
    youtube: 'youtube',
    tg: 'telegram',
    telegram: 'telegram',
    gg: 'google',
    google: 'google',
    fb: 'facebook',
    facebook: 'facebook',
    tt: 'tiktok',
    tiktok: 'tiktok',
    vk: 'vk',
    ya: 'yandex',
    yandex: 'yandex',
    web: 'web',
};

const MEDIUM_TO_SHORT: Record<string, string> = {
    bio: 'bio',
    shorts: 'sh',
    reels: 'rl',
    video: 'vd',
    stories: 'st',
    post: 'ps',
    social: 'sc',
    portal: 'pt',
    referral: 'rf',
    cpc: 'cpc',
    email: 'em',
};

const SHORT_TO_MEDIUM: Record<string, string> = {
    bio: 'bio',
    sh: 'shorts',
    shorts: 'shorts',
    rl: 'reels',
    reels: 'reels',
    vd: 'video',
    video: 'video',
    st: 'stories',
    stories: 'stories',
    ps: 'post',
    post: 'post',
    sc: 'social',
    social: 'social',
    pt: 'portal',
    portal: 'portal',
    rf: 'referral',
    referral: 'referral',
    cpc: 'cpc',
    em: 'email',
};

const KNOWN_PORTAL_SOURCES = new Set<string>([
    'instagram',
    'youtube',
    'telegram',
    'google',
    'facebook',
    'tiktok',
    'vk',
    'yandex',
    'web',
    'direct',
    'newsletter',
    'email',
    'partner',
    'referral',
]);

/**
 * Универсальный декодер base64 (работает в Node.js, Edge Middleware и браузере).
 */
function tryDecodeBase64Utf8(str: string): string | null {
    try {
        if (typeof atob === 'function') {
            return atob(str);
        }
        if (typeof Buffer !== 'undefined') {
            return Buffer.from(str, 'base64').toString('utf8');
        }
        return null;
    } catch {
        return null;
    }
}

/**
 * Проверяет, выглядит ли строка как чувствительные данные (email, токен, JWT, секрет).
 */
export function isSensitiveValue(raw: string | null | undefined): boolean {
    if (!raw) return false;
    const trimmed = raw.trim();
    if (!trimmed) return false;
    // Raw email
    if (trimmed.includes('@')) return true;
    // JWT token pattern (eyJ...)
    if (/^eyJ[A-Za-z0-9_-]{8,}/.test(trimmed)) return true;
    // Explicit auth/secret prefixes (включая одноразовые токены привязки lt_)
    if (/^(lt_|link_|token_|auth_|secret_|bearer[\s_]|session_|pwd_|pass_)/i.test(trimmed)) return true;
    // Base64-encoded email check
    if (/^[A-Za-z0-9+/=_-]{8,}$/.test(trimmed) && !trimmed.includes('--')) {
        const decoded = tryDecodeBase64Utf8(trimmed);
        if (decoded && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decoded)) {
            return true;
        }
    }
    return false;
}

/**
 * Санитизирует одиночное значение UTM для безопасного хранения.
 * Возвращает null, если значение пустое, содержит чувствительные данные или некорректно.
 */
export function sanitizeUtmValue(raw: string | null | undefined, maxLen = 64): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (isSensitiveValue(trimmed)) return null;
    // Разрешаем латиницу, кириллицу, цифры, _, -, ., /
    const cleaned = trimmed.replace(/[^A-Za-zА-Яа-яЁё0-9_.\-\/]/g, '').slice(0, maxLen);
    return cleaned.length > 0 ? cleaned : null;
}

/**
 * Нормализует utm_source (приводит синонимы ig -> instagram, yt -> youtube, нижний регистр).
 */
export function normalizeUtmSource(raw: string | null | undefined): string | null {
    const cleaned = sanitizeUtmValue(raw, 48);
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();
    if (SHORT_TO_SOURCE[lower]) return SHORT_TO_SOURCE[lower];
    return lower;
}

/**
 * Нормализует utm_medium (нижний регистр, синонимы).
 */
export function normalizeUtmMedium(raw: string | null | undefined): string | null {
    const cleaned = sanitizeUtmValue(raw, 48);
    if (!cleaned) return null;
    const lower = cleaned.toLowerCase();
    if (SHORT_TO_MEDIUM[lower]) return SHORT_TO_MEDIUM[lower];
    return lower;
}

/**
 * Нормализует набор UTM-параметров портала (из URL query или cookies).
 * Для пары instagram + bio + profile возвращает канонический набор.
 */
export function normalizePortalUtm(input: Partial<AttributionFields>): AttributionFields {
    const utm_source = normalizeUtmSource(input.utm_source);
    const utm_medium = normalizeUtmMedium(input.utm_medium);
    const utm_campaign = sanitizeUtmValue(input.utm_campaign, 64);
    const utm_content = sanitizeUtmValue(input.utm_content, 64);

    return {
        utm_source,
        utm_medium,
        utm_campaign,
        utm_content,
    };
}

/**
 * Проверяет, содержит ли URL валидные маркетинговые UTM-параметры,
 * при наличии которых нужно атомарно обновить весь набор UTM-кук.
 */
export function hasIncomingUtmCampaign(searchParams: URLSearchParams): boolean {
    const src = sanitizeUtmValue(searchParams.get('utm_source'), 48);
    const med = sanitizeUtmValue(searchParams.get('utm_medium'), 48);
    const camp = sanitizeUtmValue(searchParams.get('utm_campaign'), 64);
    const cont = sanitizeUtmValue(searchParams.get('utm_content'), 64);
    return Boolean(src || med || camp || cont);
}

/**
 * Извлекает нормализованный набор UTM из URLSearchParams.
 */
export function extractUtmFromSearchParams(searchParams: URLSearchParams): AttributionFields {
    return normalizePortalUtm({
        utm_source: searchParams.get('utm_source'),
        utm_medium: searchParams.get('utm_medium'),
        utm_campaign: searchParams.get('utm_campaign'),
        utm_content: searchParams.get('utm_content'),
    });
}

/**
 * Строит безопасный start-параметр для Telegram deep link (https://t.me/vireyou_bot?start=<param>)
 * при переходе пользователя с портала в бота.
 *
 * Формат:
 * - Без UTM: `web_<entry>` (например, `web_protein` или `web_portal`)
 * - С UTM: `web_<entry>--<src>--<med>--<camp>` (разделитель `--`, допустим в Telegram `[A-Za-z0-9_-]`)
 *   Пример для Instagram bio/profile из калькулятора белка:
 *   `web_protein--ig--bio--profile` (29 символов, сохраняет префикс `web_protein` и источник `instagram`).
 *
 * Строго гарантирует:
 * - только символы `[A-Za-z0-9_-]`;
 * - длина <= 64 символов;
 * - отсутствие PII/email/токенов.
 */
export function buildPortalToBotStartParam(
    entry: 'protein' | 'portal' | 'auth' | 'cabinet' | 'pricing' = 'portal',
    utm?: Partial<AttributionFields> | null
): string {
    const cleanEntry = entry.replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) || 'portal';
    const base = `web_${cleanEntry}`;

    if (!utm) return base;

    const norm = normalizePortalUtm(utm);
    if (!norm.utm_source && !norm.utm_medium && !norm.utm_campaign) {
        return base;
    }

    const rawSrc = norm.utm_source || '';
    const srcCode = (SOURCE_TO_SHORT[rawSrc] || rawSrc.replace(/[^A-Za-z0-9]/g, '')).slice(0, 10) || 'x';

    const rawMed = norm.utm_medium || '';
    const medCode = (MEDIUM_TO_SHORT[rawMed] || rawMed.replace(/[^A-Za-z0-9]/g, '')).slice(0, 10) || 'x';

    // Кампанию очищаем до допустимых символов Telegram, избегая '--' внутри самой кампании
    const rawCamp = (norm.utm_campaign || '')
        .replace(/[^A-Za-z0-9_-]/g, '')
        .replace(/--+/g, '-');

    const prefix = `${base}--${srcCode}--${medCode}`;
    if (!rawCamp) {
        return prefix.slice(0, TELEGRAM_START_MAX_LENGTH);
    }

    const availableForCamp = TELEGRAM_START_MAX_LENGTH - prefix.length - 2; // 2 for '--'
    if (availableForCamp <= 0) {
        return prefix.slice(0, TELEGRAM_START_MAX_LENGTH);
    }

    const campCode = rawCamp.slice(0, availableForCamp);
    return `${prefix}--${campCode}`;
}

/**
 * Формирует полную ссылку на Telegram-бота с сохранением атрибуции.
 */
export function buildPortalToBotUrl(
    entry: 'protein' | 'portal' | 'auth' | 'cabinet' | 'pricing' = 'portal',
    utm?: Partial<AttributionFields> | null,
    botUsername = 'vireyou_bot'
): string {
    const startParam = buildPortalToBotStartParam(entry, utm);
    return `https://t.me/${botUsername}?start=${startParam}`;
}

/**
 * Централизованный парсер payload команды `/start <payload>` Telegram-бота.
 */
export function parseBotStartPayload(rawPayload: string | null | undefined): ParsedBotPayload {
    const baseEmpty: ParsedBotPayload = {
        rawPayload: rawPayload ?? null,
        safePayload: null,
        kind: 'empty',
        isMarketing: false,
        isSensitive: false,
        isInternalTest: false,
        viaPortal: false,
        portalEntry: null,
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        utm_content: null,
        refId: null,
        squadId: null,
        linkUserId: null,
        linkToken: null,
        legacyEmail: null,
    };

    if (!rawPayload || !rawPayload.trim()) {
        return baseEmpty;
    }

    const payload = rawPayload.trim();

    // 1. Служебные/технические привязки (чувствительные — никогда не попадают в аналитику)
    if (payload.startsWith('lt_')) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: '[redacted_link]',
            kind: 'link_token',
            isSensitive: true,
            linkToken: payload,
        };
    }

    if (payload.startsWith('link_')) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: '[redacted_link]',
            kind: 'link',
            isSensitive: true,
            linkUserId: payload.slice('link_'.length) || null,
        };
    }

    // 2. Марафон / реферал / сквад (не маркетинговые UTM)
    if (payload === 'marathon') {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: 'marathon',
            kind: 'marathon',
        };
    }

    if (payload.startsWith('ref_')) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: '[referral]',
            kind: 'referral',
            refId: payload.slice('ref_'.length) || null,
        };
    }

    if (payload.startsWith('sq_')) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: 'sq',
            kind: 'squad',
            squadId: payload.slice('sq_'.length) || null,
        };
    }

    // 3. Внутренние тестовые payload (test_*, qa_*, dev_*, debug_*)
    if (/^(test_|qa_|dev_|debug_)/i.test(payload)) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: sanitizeUtmValue(payload, 64),
            kind: 'internal_test',
            isInternalTest: true,
        };
    }

    // 4. Instagram: ig_bio и другие ig_* кампании
    if (payload === 'ig_bio') {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: 'ig_bio',
            kind: 'marketing',
            isMarketing: true,
            utm_source: 'instagram',
            utm_medium: 'bio',
            utm_campaign: 'profile',
        };
    }

    if (payload.startsWith('ig_')) {
        const rest = payload.slice(3);
        const safeRest = sanitizeUtmValue(rest, 60);
        if (!safeRest) {
            return { ...baseEmpty, rawPayload: payload, kind: 'unknown' };
        }
        // ig_reels_<camp>, ig_stories_<camp>, ig_post_<camp>, ig_shorts_<camp>, ig_bio_<camp>
        const subMatch = safeRest.match(/^(reels|stories|post|shorts|bio)_(.+)$/i);
        if (subMatch) {
            return {
                ...baseEmpty,
                rawPayload: payload,
                safePayload: sanitizeUtmValue(payload, 64),
                kind: 'marketing',
                isMarketing: true,
                utm_source: 'instagram',
                utm_medium: subMatch[1].toLowerCase(),
                utm_campaign: subMatch[2],
            };
        }
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: sanitizeUtmValue(payload, 64),
            kind: 'marketing',
            isMarketing: true,
            utm_source: 'instagram',
            utm_medium: 'social',
            utm_campaign: safeRest,
        };
    }

    // 5. YouTube: yt_* (полная обратная совместимость с существующими ссылками)
    if (payload.startsWith('yt_')) {
        const safePayload = sanitizeUtmValue(payload, 64);
        if (!safePayload) {
            return { ...baseEmpty, rawPayload: payload, kind: 'unknown' };
        }
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload,
            kind: 'marketing',
            isMarketing: true,
            utm_source: 'youtube',
            utm_medium: null,
            utm_campaign: safePayload,
        };
    }

    // 6. Переходы с портала: новый формат web_<entry>--<src>--<med>--<camp> и legacy web_protein[_<camp>]
    if (payload.startsWith('web_')) {
        const safePayload = sanitizeUtmValue(payload, 64);
        if (!safePayload) {
            return { ...baseEmpty, rawPayload: payload, kind: 'unknown' };
        }

        // Новый сквозной формат: web_<entry>--<src>--<med>[--<camp>]
        if (safePayload.includes('--')) {
            const parts = safePayload.split('--');
            const entryRaw = parts[0].replace(/^web_/, '') || 'portal';
            const srcRaw = parts[1] && parts[1] !== 'x' ? parts[1] : null;
            const medRaw = parts[2] && parts[2] !== 'x' ? parts[2] : null;
            const campRaw = parts.slice(3).join('--') || null;

            const normalizedSource = srcRaw ? normalizeUtmSource(srcRaw) : null;
            const normalizedMedium = medRaw ? normalizeUtmMedium(medRaw) : null;
            const normalizedCampaign = campRaw ? sanitizeUtmValue(campRaw, 64) : null;

            // Если передан валидный внешний источник (например instagram), сохраняем его;
            // иначе фиксируем портальный переход (web / portal).
            const finalSource = normalizedSource || 'web';
            const finalMedium = normalizedMedium || (finalSource === 'web' ? 'portal' : null);
            const finalCampaign = normalizedCampaign || entryRaw;

            return {
                ...baseEmpty,
                rawPayload: payload,
                safePayload,
                kind: 'portal_bridge',
                isMarketing: Boolean(normalizedSource && normalizedSource !== 'web'),
                viaPortal: true,
                portalEntry: entryRaw,
                utm_source: finalSource,
                utm_medium: finalMedium,
                utm_campaign: finalCampaign,
            };
        }

        // Legacy формат: web_protein или web_protein_<campaign> или web_<other>
        if (safePayload === 'web_protein' || safePayload.startsWith('web_protein_')) {
            const legacyCamp = safePayload.replace(/^web_protein_?/, '') || 'protein';
            return {
                ...baseEmpty,
                rawPayload: payload,
                safePayload,
                kind: 'portal_bridge',
                isMarketing: false,
                viaPortal: true,
                portalEntry: 'protein',
                utm_source: 'web',
                utm_medium: 'portal',
                utm_campaign: legacyCamp,
            };
        }

        const otherEntry = safePayload.replace(/^web_/, '') || 'portal';
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload,
            kind: 'portal_bridge',
            isMarketing: false,
            viaPortal: true,
            portalEntry: otherEntry,
            utm_source: 'web',
            utm_medium: 'portal',
            utm_campaign: otherEntry,
        };
    }

    // 7. Проверка на чувствительные данные / legacy email-привязку (только после исключения маркетинговых префиксов!)
    if (payload.includes('@')) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: '[redacted_email]',
            kind: 'email_legacy',
            isSensitive: true,
            legacyEmail: payload,
        };
    }

    // Проверка base64-encoded email (используется старыми ссылками из профиля)
    if (/^[A-Za-z0-9+/=_-]{8,}$/.test(payload)) {
        const decoded = tryDecodeBase64Utf8(payload);
        if (decoded && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decoded)) {
            return {
                ...baseEmpty,
                rawPayload: payload,
                safePayload: '[redacted_email]',
                kind: 'email_legacy',
                isSensitive: true,
                legacyEmail: decoded,
            };
        }
    }

    // Прочие чувствительные токены (JWT, auth_, token_, secret_)
    if (isSensitiveValue(payload)) {
        return {
            ...baseEmpty,
            rawPayload: payload,
            safePayload: '[redacted_token]',
            kind: 'unknown',
            isSensitive: true,
        };
    }

    // 8. Неизвестный / некорректный payload — НЕ превращается в utm_source!
    return {
        ...baseEmpty,
        rawPayload: payload,
        safePayload: sanitizeUtmValue(payload, 64),
        kind: 'unknown',
        isMarketing: false,
    };
}

/**
 * Проверяет, является ли источник известным маркетинговым каналом (для валидации).
 */
export function isKnownMarketingSource(source: string | null | undefined): boolean {
    if (!source) return false;
    return KNOWN_PORTAL_SOURCES.has(source.toLowerCase());
}
