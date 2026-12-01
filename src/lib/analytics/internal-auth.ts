/**
 * Криптографически защищённая маркировка внутреннего и тестового трафика VIReYou (v2).
 *
 * Свойства безопасности (DEV-001 п. 7):
 * 1. Токен активации имеет ограниченный срок действия (TTL = 2 часа по умолчанию): `<expUnix>.<hmac24>`.
 * 2. Подписанная HttpOnly-кука также имеет ограниченный срок действия (TTL = 7 дней): `v2.<expUnix>.<hmac32>`.
 * 3. Многоразовость токена в пределах 2-часового окна позволяет корректно пережить предварительный
 *    переход сканера ссылок Meta в Instagram Direct, не блокируя последующий клик на телефоне.
 * 4. После активации токен немедленно удаляется из URL через 303/307 редирект с `Referrer-Policy: no-referrer`.
 * 5. Работает одинаково в Next.js Edge Middleware и Node.js API routes (Web Crypto API).
 */

const ACTIVATION_PREFIX = 'vireyou:internal-activate:v2:';
const COOKIE_PREFIX = 'vireyou:internal-cookie:v2:';
const TEST_HARNESS_MSG = 'vireyou:test-harness:v2';

export const ACTIVATION_TOKEN_TTL_SECONDS = 2 * 60 * 60; // 2 hours
export const INTERNAL_COOKIE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

function getSigningSecret(): string | null {
    return (
        process.env.ANALYTICS_INTERNAL_SECRET ||
        process.env.JWT_SECRET ||
        process.env.DIAGNOSTIC_REPORT_HMAC_SECRET ||
        (process.env.NODE_ENV !== 'production' ? 'dev-local-analytics-internal-secret' : null)
    );
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
    const encoder = new TextEncoder();
    const cryptoKey = await globalThis.crypto.subtle.importKey(
        'raw',
        encoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sigBuffer = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
    return Array.from(new Uint8Array(sigBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function timingSafeEqualStr(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}

/**
 * Генерирует ограниченный по времени токен активации `<expUnix>.<hmac24>` (по умолчанию TTL 2 часа).
 */
export async function createTimedActivationToken(
    ttlSeconds: number = ACTIVATION_TOKEN_TTL_SECONDS
): Promise<{ token: string; expiresAt: Date } | null> {
    const secret = getSigningSecret();
    if (!secret) return null;
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = (await hmacSha256Hex(secret, `${ACTIVATION_PREFIX}${exp}`)).slice(0, 24);
    return {
        token: `${exp}.${sig}`,
        expiresAt: new Date(exp * 1000),
    };
}

/**
 * Проверяет ограниченный по времени токен активации `<expUnix>.<hmac24>`.
 */
export async function verifyInternalActivationToken(candidate: string | null | undefined): Promise<boolean> {
    if (!candidate || typeof candidate !== 'string') return false;
    const secret = getSigningSecret();
    if (!secret) return false;

    const parts = candidate.trim().split('.');
    if (parts.length !== 2) return false;

    const [expStr, sig] = parts;
    if (!/^\d{10,12}$/.test(expStr) || !/^[0-9a-f]{24}$/i.test(sig)) return false;

    const exp = Number(expStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > exp) return false; // Expired!

    const expectedSig = (await hmacSha256Hex(secret, `${ACTIVATION_PREFIX}${expStr}`)).slice(0, 24);
    return timingSafeEqualStr(sig.toLowerCase(), expectedSig);
}

/**
 * Генерирует подписанную HttpOnly cookie `v2.<expUnix>.<hmac32>` с ограниченным сроком действия.
 */
export async function createSignedInternalCookieValue(
    ttlSeconds: number = INTERNAL_COOKIE_TTL_SECONDS
): Promise<{ value: string; expiresAt: Date; maxAge: number } | null> {
    const secret = getSigningSecret();
    if (!secret) return null;
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = (await hmacSha256Hex(secret, `${COOKIE_PREFIX}${exp}`)).slice(0, 32);
    return {
        value: `v2.${exp}.${sig}`,
        expiresAt: new Date(exp * 1000),
        maxAge: ttlSeconds,
    };
}

/**
 * Проверяет подпись и срок действия cookie `vireyou_internal`.
 * Возвращает `{ valid, expiresAt }`. Неподписанное значение `1` и истекшие куки отклоняются.
 */
export async function inspectSignedInternalCookie(
    cookieValue: string | null | undefined
): Promise<{ valid: boolean; expiresAt: Date | null }> {
    if (!cookieValue || typeof cookieValue !== 'string') {
        return { valid: false, expiresAt: null };
    }
    const secret = getSigningSecret();
    if (!secret) {
        return { valid: false, expiresAt: null };
    }

    const parts = cookieValue.trim().split('.');
    if (parts.length !== 3 || parts[0] !== 'v2') {
        return { valid: false, expiresAt: null };
    }

    const [, expStr, sig] = parts;
    if (!/^\d{10,12}$/.test(expStr) || !/^[0-9a-f]{32}$/i.test(sig)) {
        return { valid: false, expiresAt: null };
    }

    const exp = Number(expStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > exp) {
        return { valid: false, expiresAt: null };
    }

    const expectedSig = (await hmacSha256Hex(secret, `${COOKIE_PREFIX}${expStr}`)).slice(0, 32);
    if (!timingSafeEqualStr(sig.toLowerCase(), expectedSig)) {
        return { valid: false, expiresAt: null };
    }

    return { valid: true, expiresAt: new Date(exp * 1000) };
}

export async function verifySignedInternalCookie(cookieValue: string | null | undefined): Promise<boolean> {
    const res = await inspectSignedInternalCookie(cookieValue);
    return res.valid;
}

/**
 * Серверный секретный токен для автоматических E2E тест-скриптов (не используется в браузере).
 */
export async function getServerTestHarnessToken(): Promise<string | null> {
    const secret = getSigningSecret();
    if (!secret) return null;
    return (await hmacSha256Hex(secret, TEST_HARNESS_MSG)).slice(0, 32);
}

export async function verifyServerTestHarnessToken(candidate: string | null | undefined): Promise<boolean> {
    if (!candidate || typeof candidate !== 'string') return false;
    const expected = await getServerTestHarnessToken();
    if (!expected) return false;
    return timingSafeEqualStr(candidate.trim(), expected);
}
