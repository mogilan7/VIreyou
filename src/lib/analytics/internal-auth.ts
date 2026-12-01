/**
 * Криптографически защищённая маркировка внутреннего и тестового трафика VIReYou.
 *
 * Работает одинаково в Next.js Edge Middleware и Node.js API routes (Web Crypto API).
 * Гарантирует, что произвольный пользователь не может подделать флаг `is_internal` / `is_test`
 * через публичный API `/api/analytics/log` или query-параметр `?internal=1`.
 */

const ACTIVATION_MESSAGE = 'vireyou:internal-activate:v1';
const COOKIE_MESSAGE = 'vireyou:internal-cookie:v1';

function getSigningSecret(): string | null {
    return (
        process.env.ANALYTICS_INTERNAL_SECRET ||
        process.env.DIAGNOSTIC_REPORT_HMAC_SECRET ||
        process.env.JWT_SECRET ||
        (process.env.NODE_ENV !== 'production' ? 'dev-local-analytics-internal-secret' : null)
    );
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(secret);
    const msgData = encoder.encode(message);

    const cryptoKey = await globalThis.crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
    );
    const sigBuffer = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, msgData);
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
 * Возвращает секретный токен активации для ссылки `?internal=<token>` (24 hex-символа).
 */
export async function getInternalActivationToken(): Promise<string | null> {
    const secret = getSigningSecret();
    if (!secret) return null;
    const hex = await hmacSha256Hex(secret, ACTIVATION_MESSAGE);
    return hex.slice(0, 24);
}

/**
 * Проверяет токен активации из query `?internal=<token>` или серверного тест-заголовка.
 */
export async function verifyInternalActivationToken(candidate: string | null | undefined): Promise<boolean> {
    if (!candidate || typeof candidate !== 'string') return false;
    const expected = await getInternalActivationToken();
    if (!expected) return false;
    return timingSafeEqualStr(candidate.trim(), expected);
}

/**
 * Генерирует подписанное значение HttpOnly cookie `vireyou_internal`.
 */
export async function createSignedInternalCookieValue(): Promise<string | null> {
    const secret = getSigningSecret();
    if (!secret) return null;
    const hex = await hmacSha256Hex(secret, COOKIE_MESSAGE);
    return `v1.${hex.slice(0, 32)}`;
}

/**
 * Проверяет подпись cookie `vireyou_internal`. Неподписанное значение `1` отклоняется.
 */
export async function verifySignedInternalCookie(cookieValue: string | null | undefined): Promise<boolean> {
    if (!cookieValue || typeof cookieValue !== 'string') return false;
    const expected = await createSignedInternalCookieValue();
    if (!expected) return false;
    return timingSafeEqualStr(cookieValue.trim(), expected);
}
