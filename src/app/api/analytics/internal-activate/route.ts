import { NextRequest, NextResponse } from 'next/server';
import {
    verifyInternalActivationToken,
    createSignedInternalCookieValue,
} from '@/lib/analytics/internal-auth';

/**
 * Активирует подписанную HttpOnly cookie `vireyou_internal` по временному токену `?t=<exp>.<sig>`
 * и немедленно перенаправляет (303) на `/api/analytics/internal-status` БЕЗ токена в URL.
 *
 * - Не монтирует портальный AnalyticsTracker -> не создаёт лишний `portal_visit`.
 * - Устойчив к предварительным переходам сканеров ссылок Meta в Instagram Direct (токен
 *   действует в рамках TTL 2 часа и не сгорает от предпросмотра).
 * - Заголовки `Referrer-Policy: no-referrer` и `Cache-Control: no-store` предотвращают утечку токена.
 */
export async function GET(req: NextRequest) {
    const token = req.nextUrl.searchParams.get('t');
    const isValid = await verifyInternalActivationToken(token);

    const origin = (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin).replace(/\/$/, '');

    if (!isValid) {
        return new NextResponse(
            `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VIReYou — Тестовый режим</title></head><body style="font-family:system-ui,sans-serif;padding:24px;max-width:480px;margin:auto;"><h2>❌ Ссылка активации недействительна или истекла</h2><p>Запросите новую ссылку в <code>/api/analytics/internal-session</code> (действует 2 часа).</p></body></html>`,
            {
                status: 403,
                headers: {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Cache-Control': 'no-store, private',
                    'Referrer-Policy': 'no-referrer',
                },
            }
        );
    }

    const signedCookie = await createSignedInternalCookieValue();
    if (!signedCookie) {
        return NextResponse.json(
            { error: 'Server signing secret is not configured' },
            { status: 500, headers: { 'Cache-Control': 'no-store' } }
        );
    }

    const res = NextResponse.redirect(`${origin}/api/analytics/internal-status`, {
        status: 303,
        headers: {
            'Cache-Control': 'no-store, private',
            'Referrer-Policy': 'no-referrer',
        },
    });

    res.cookies.set('vireyou_internal', signedCookie.value, {
        maxAge: signedCookie.maxAge,
        path: '/',
        sameSite: 'lax',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
    });

    return res;
}
