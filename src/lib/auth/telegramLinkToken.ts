import crypto from 'crypto';
import prisma from '../prisma';

/**
 * Безопасная одноразовая привязка Telegram-аккаунта (DEV-001 п. 4):
 * - Не использует email/base64-email или сырой UUID пользователя в ссылке.
 * - Генерирует 128-битный случайный токен `lt_<32hex>` (35 символов, лимит Telegram 64).
 * - В БД (`SystemSetting`) хранится только SHA-256 хеш токена + `{ userId, exp }`.
 * - Срок действия — 15 минут; при первом использовании запись атомарно удаляется (single-use).
 * - В `attribution.ts` префикс `lt_` классифицируется как `isSensitive=true` и редактируется
 *   в аналитике (`[redacted_link]`).
 */

export const LINK_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const KEY_PREFIX = 'tg_link_v1:';

function hashLinkToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createOneTimeTelegramLinkToken(userId: string): Promise<string> {
    const rawHex = crypto.randomBytes(16).toString('hex'); // 128-bit entropy
    const token = `lt_${rawHex}`;
    const key = `${KEY_PREFIX}${hashLinkToken(token)}`;
    const exp = Date.now() + LINK_TOKEN_TTL_MS;

    await prisma.systemSetting.create({
        data: {
            key,
            value: JSON.stringify({ userId, exp }),
        },
    });

    return token;
}

export async function createOneTimeTelegramLinkUrl(
    userId: string,
    botUsername = 'vireyou_bot'
): Promise<string> {
    const token = await createOneTimeTelegramLinkToken(userId);
    return `https://t.me/${botUsername}?start=${token}`;
}

/**
 * Атомарно потребляет одноразовый токен привязки.
 * Возвращает `userId` если токен валиден и не истёк, иначе `null`.
 */
export async function consumeOneTimeTelegramLinkToken(
    token: string | null | undefined
): Promise<string | null> {
    if (!token || !/^lt_[0-9a-f]{32}$/.test(token.trim())) {
        return null;
    }
    const key = `${KEY_PREFIX}${hashLinkToken(token.trim())}`;

    try {
        // Атомарное удаление гарантирует защиту от повторного использования (replay attack)
        const deleted = await prisma.systemSetting.delete({
            where: { key },
        });
        const payload = JSON.parse(deleted.value) as { userId?: string; exp?: number };
        if (!payload?.userId || !payload?.exp || Date.now() > payload.exp) {
            return null;
        }
        return payload.userId;
    } catch {
        // Запись не найдена или уже была использована
        return null;
    }
}
