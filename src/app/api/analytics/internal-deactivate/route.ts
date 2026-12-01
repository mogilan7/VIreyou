import { NextResponse } from 'next/server';

/**
 * Безопасное завершение внутренней тестовой сессии (удаляет HttpOnly cookie `vireyou_internal`).
 */
export async function GET() {
    const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VIReYou — Тестовый режим отключён</title></head><body style="font-family:system-ui,sans-serif;padding:24px;max-width:480px;margin:auto;line-height:1.5;">
        <h2>✅ Тестовый режим отключён</h2>
        <p>Cookie <code>vireyou_internal</code> удалена из этого браузера.</p>
      </body></html>`;

    const res = new NextResponse(html, {
        status: 200,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store, private',
            'Referrer-Policy': 'no-referrer',
        },
    });

    res.cookies.delete('vireyou_internal');
    return res;
}
