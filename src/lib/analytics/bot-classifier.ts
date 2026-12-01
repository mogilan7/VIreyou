/**
 * Неразрушающая классификация автоматического и подозрительного трафика (Meta link scanners и боты).
 *
 * Правила (DEV-001 п. 6):
 * - Ни один одиночный referrer (например m.facebook.com) или одиночный User-Agent / версия Chrome
 *   НЕ являются достаточным доказательством бота.
 * - Instagram IAB UA НЕ считается безусловным доказательством человеческого трафика:
 *   поддельный Instagram UA с `navigator.webdriver === true` или явной сигнатурой бота
 *   корректно классифицируется как `confirmed_bot`, а при >= 2 независимых аномалиях — как `suspected_bot`.
 * - События НЕ удаляются и `suspected_bot` НЕ исключается из основной воронки автоматически;
 *   классификация сохраняется в `meta.traffic_class` и `meta.bot_signals` для раздельного анализа.
 */

export type TrafficClass = 'human' | 'suspected_bot' | 'confirmed_bot';

export interface TrafficClassification {
    traffic_class: TrafficClass;
    bot_signals: string[];
    is_in_app_browser: boolean;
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

    const isInstagramIabUa = /\bInstagram\s+\d+/i.test(ua) || /\b(FBAN|FBAV)\b/i.test(ua);

    // 1. Подтверждённый бот: явная сигнатура краулера/headless ИЛИ navigator.webdriver === true
    if (input.webdriver === true) {
        signals.push('navigator_webdriver');
    }
    for (const pat of CONFIRMED_BOT_UA_PATTERNS) {
        if (ua && pat.re.test(ua)) {
            signals.push(pat.name);
        }
    }
    if (signals.length > 0) {
        return { traffic_class: 'confirmed_bot', bot_signals: signals, is_in_app_browser: isInstagramIabUa };
    }

    // 2. Многофакторная оценка предполагаемого бота (строго >= 2 независимых сигнала)
    if (!ua) {
        signals.push('empty_ua');
    }

    const chromeMatch = ua.match(/\bChrome\/(\d+)\./i);
    if (chromeMatch) {
        const major = parseInt(chromeMatch[1], 10);
        // Устаревший (< 90, до 2021 г.) или аномально завышенный (> 165) Chrome
        if (major < 90 || major > 165) {
            signals.push(`anomalous_chrome_v${major}`);
        }
    }

    // Несогласованность: utm_source=instagram + referrer facebook.com без признаков Instagram/FB IAB
    if (ref && /^https?:\/\/(m|www)\.facebook\.com(\/|$)/i.test(ref) && input.utmSource === 'instagram' && !isInstagramIabUa) {
        signals.push('fb_shim_ref_without_iab_ua');
    }

    // Несогласованность: Instagram IAB UA, но при этом десктопный Windows/Macintosh без Mobile
    if (isInstagramIabUa && /Windows NT|Macintosh/i.test(ua) && !/Mobile|Android|iPhone|iPad/i.test(ua)) {
        signals.push('desktop_spoofed_instagram_ua');
    }

    if (signals.length >= 2) {
        return { traffic_class: 'suspected_bot', bot_signals: signals, is_in_app_browser: isInstagramIabUa };
    }

    return { traffic_class: 'human', bot_signals: signals, is_in_app_browser: isInstagramIabUa };
}
