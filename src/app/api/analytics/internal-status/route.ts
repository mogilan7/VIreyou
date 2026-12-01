import { NextRequest, NextResponse } from 'next/server';
import { inspectSignedInternalCookie } from '@/lib/analytics/internal-auth';

/**
 * Безопасная страница/эндпоинт подтверждения статуса тестовой изоляции для текущего браузера
 * (включая анонимный Instagram In-App Browser). Не раскрывает токены и не создаёт `portal_visit`.
 */
export async function GET(req: NextRequest) {
    const cookieVal = req.cookies.get('vireyou_internal')?.value;
    const status = await inspectSignedInternalCookie(cookieVal);

    const wantsJson = req.headers.get('accept')?.includes('application/json')
        && !req.headers.get('accept')?.includes('text/html');

    if (wantsJson) {
        return NextResponse.json(
            {
                internal_mode: status.valid,
                expires_at_utc: status.expiresAt ? status.expiresAt.toISOString() : null,
            },
            {
                headers: {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Cache-Control': 'no-store, private',
                    'Referrer-Policy': 'no-referrer',
                },
            }
        );
    }

    const html = status.valid
        ? `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VIReYou — Тестовый режим активен</title></head><body style="font-family:system-ui,sans-serif;padding:24px;max-width:480px;margin:auto;line-height:1.5;">
            <h2 style="color:#15803d;">✅ Тестовая изоляция АКТИВНА</h2>
            <p>События этого браузера помечаются на сервере как <code>is_internal=true</code> и <strong>исключены из реальной аналитики</strong>.</p>
            <p><strong>Действует до:</strong> ${status.expiresAt?.toISOString()}</p>
            <p>Теперь закройте эту страницу (крестиком) и перейдите по опубликованной ссылке в профиле Instagram.</p>
            <p style="margin-top:24px;"><a href="/api/analytics/internal-deactivate" style="color:#b91c1c;">Отключить тестовый режим</a></p>
          </body></html>`
        : `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VIReYou — Обычный режим</title></head><body style="font-family:system-ui,sans-serif;padding:24px;max-width:480px;margin:auto;line-height:1.5;">
            <h2>⚪ Тестовая изоляция НЕ активна</h2>
            <p>Этот браузер учитывается в обычной аналитике.</p>
          </body></html>`;

    return new NextResponse(html, {
        status: 200,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, private',
            'Referrer-Policy': 'no-referrer',
        },
    });
}

