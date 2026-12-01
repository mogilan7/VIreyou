/**
 * Неразрушающая классификация автоматического и подозрительного трафика (Meta link scanners и боты).
 *
 * Правила безопасности (DEV-001 Этап 5):
 * - Реферер m.facebook.com или версия Chrome ПО ОТДЕЛЬНОСТИ НЕ считаются доказательством бота.
 * - Реальные пользователи Instagram In-App Browser (`l.instagram.com`, `Instagram ... IABMV/1`)
 *   всегда классифицируются как `human`.
 * - `confirmed_bot` ставится только по явным сигнатурам ботов/краулеров или `navigator.webdriver === true`.
 * - `suspected_bot` требует >= 2 независимых аномальных сигналов и используется только для маркировки
 *   в `meta.traffic_class`, не удаляя и не отбрасывая события из основной воронки.
 */

export type TrafficClass = 'human' | 'suspected_bot' | 'confirmed_bot';

export interface TrafficClassification {
    traffic_class: TrafficClass;
    bot_signals: string[];
}

const CONFIRMED_BOT_UA_PATTERNS: Array<{ name: string; re: RegExp }> = [
    { name: 'meta_crawler', re: /facebookexternalhit|meta-externalagent|meta-externalfetcher|facebot/i },
    { name: 'search_crawler', re: /googlebot|bingbot|yandexbot|duckduckbot|baiduspider|applebot/i },
    { name: 'messenger_preview', re: /telegrambot|whatsapp|slackbot|discordbot|twitterbot|linkedinbot/i },
    { name: 'headless_browser', re: /headlesschrome|puppeteer|playwright|phantomjs|selenium/i },
    { name: 'cli_http_client', re: /\b(curl|wget|python-requests|go-http-client|axios|node-fetch|libwww-perl)\b/i },
];

export function classifyPortalTraffic(input: {
    userAgent?: string | null;
    referrer?: string | null;
    utmSource?: string | null;
    webdriver?: boolean | null;
}): TrafficClassification {
    const ua = (input.userAgent || '').trim();
    const ref = (input.referrer || '').trim();
    const signals: string[] = [];

    // 1. Явные признаки подтверждённого бота / автоматизации
    if (input.webdriver === true) {
        signals.push('navigator_webdriver');
    }
    for (const pat of CONFIRMED_BOT_UA_PATTERNS) {
        if (ua && pat.re.test(ua)) {
            signals.push(pat.name);
        }
    }
    if (signals.length > 0) {
        return { traffic_class: 'confirmed_bot', bot_signals: signals };
    }

    // 2. Реальный Instagram / Facebook In-App Browser — защищаем от ложных срабатываний
    const isRealInstagramOrFbIab = /\bInstagram\s+\d+/i.test(ua) || /\b(FBAN|FBAV)\b/i.test(ua);
    if (isRealInstagramOrFbIab) {
        return { traffic_class: 'human', bot_signals: [] };
    }

    // 3. Многофакторная проверка на предполагаемого бота (требуется >= 2 независимых сигнала)
    if (!ua) {
        signals.push('empty_ua');
    }

    const chromeMatch = ua.match(/\bChrome\/(\d+)\./i);
    if (chromeMatch) {
        const major = parseInt(chromeMatch[1], 10);
        // Подозрительно устаревший (< 90, до 2021 г.) или аномально завышенный (> 155) Chrome
        if (major < 90 || major > 155) {
            signals.push(`anomalous_chrome_v${major}`);
        }
    }

    if (ref && /^https?:\/\/(m|www)\.facebook\.com(\/|$)/i.test(ref) && input.utmSource === 'instagram') {
        signals.push('fb_shim_ref_without_iab_ua');
    }

    if (signals.length >= 2) {
        return { traffic_class: 'suspected_bot', bot_signals: signals };
    }

    return { traffic_class: 'human', bot_signals: signals };
}
