import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth/guards';
import {
    getInternalActivationToken,
    createSignedInternalCookieValue,
} from '@/lib/analytics/internal-auth';

/**
 * Admin-only endpoint для безопасной активации режима внутреннего/тестового трафика.
 *
 * 1. Сразу выставляет подписанную HttpOnly cookie `vireyou_internal` в текущем браузере админа.
 * 2. Возвращает одноразовую/секретную ссылку активации `https://vireyou.com/ru?internal=<token>`,
 *    которую админ может открыть во встроенном браузере Instagram (через DM самому себе),
 *    чтобы пометить анонимный трафик IAB до перехода по опубликованной ссылке в профиле.
 */
export async function GET(req: NextRequest) {
    try {
        await requireRole('admin');
    } catch (err: any) {
        const msg = err?.message || 'Forbidden';
        const status = msg.startsWith('Unauthorized') ? 401 : 403;
        return NextResponse.json({ error: msg }, { status });
    }

    const token = await getInternalActivationToken();
    const signedCookie = await createSignedInternalCookieValue();

    if (!token || !signedCookie) {
        return NextResponse.json(
            { error: 'Server signing secret is not configured' },
            { status: 500 }
        );
    }

    const origin = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
    const activationUrl = `${origin.replace(/\/$/, '')}/ru?internal=${token}`;
    const deactivateUrl = `${origin.replace(/\/$/, '')}/ru?internal=0`;

    const res = NextResponse.json({
        status: 'internal_mode_enabled_for_current_browser',
        activationUrlForMobileIAB: activationUrl,
        deactivateUrl,
        note: 'Отправьте activationUrlForMobileIAB себе в Instagram Direct и откройте внутри приложения Instagram ПЕРЕД переходом по опубликованной ссылке в шапке профиля.'
    });

    res.cookies.set('vireyou_internal', signedCookie, {
        maxAge: 365 * 24 * 60 * 60,
        path: '/',
        sameSite: 'lax',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
    });

    return res;
}
