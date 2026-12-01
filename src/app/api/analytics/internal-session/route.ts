import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import {
    createTimedActivationToken,
    createSignedInternalCookieValue,
} from '@/lib/analytics/internal-auth';

/**
 * Admin-only endpoint для безопасной выдачи ссылки активации тестовой сессии (TTL = 2 часа).
 * - Сразу выставляет подписанную HttpOnly cookie `vireyou_internal` (TTL 7 дней) в текущем браузере админа.
 * - Возвращает `activationUrlForMobileIAB` с ограниченным сроком действия (устойчив к предпросмотру
 *   сканером Meta в Instagram Direct; после клика немедленно убирает токен из URL через 303 redirect).
 */
export async function GET(req: NextRequest) {
    try {
        await requireRole('admin');
    } catch (err: any) {
        const msg = err?.message || 'Forbidden';
        const status = msg.startsWith('Unauthorized') ? 401 : 403;
        return NextResponse.json(
            { error: msg },
            {
                status,
                headers: {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Cache-Control': 'no-store',
                },
            }
        );
    }

    const activation = await createTimedActivationToken();
    const signedCookie = await createSignedInternalCookieValue();

    if (!activation || !signedCookie) {
        return NextResponse.json(
            { error: 'Server signing secret is not configured' },
            {
                status: 500,
                headers: {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Cache-Control': 'no-store',
                },
            }
        );
    }

    const origin = (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin).replace(/\/$/, '');
    const activationUrl = `${origin}/api/analytics/internal-activate?t=${activation.token}`;
    const statusUrl = `${origin}/api/analytics/internal-status`;
    const deactivateUrl = `${origin}/api/analytics/internal-deactivate`;

    const res = NextResponse.json(
        {
            status: 'internal_mode_enabled_for_current_browser',
            cookieExpiresAtUtc: signedCookie.expiresAt.toISOString(),
            activationTokenExpiresAtUtc: activation.expiresAt.toISOString(),
            activationUrlForMobileIAB: activationUrl,
            statusUrl,
            deactivateUrl,
            note: 'Отправьте activationUrlForMobileIAB себе в Instagram Direct и откройте внутри Instagram ПЕРЕД переходом по опубликованной ссылке профиля. Токен действует 2 часа и автоматически удаляется из URL после активации.'
        },
        {
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store, private',
                'Referrer-Policy': 'no-referrer',
            }
        }
    );

    res.cookies.set('vireyou_internal', signedCookie.value, {
        maxAge: signedCookie.maxAge,
        path: '/',
        sameSite: 'lax',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
    });

    return res;
}
