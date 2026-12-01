import createIntlMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { updateSession } from '@/utils/supabase/middleware';
import {
    hasIncomingUtmCampaign,
    extractUtmFromSearchParams,
    UTM_COOKIE_MAX_AGE_SECONDS,
} from '@/lib/analytics/attribution';
import {
    verifyInternalActivationToken,
    createSignedInternalCookieValue,
} from '@/lib/analytics/internal-auth';

const handleI18nRouting = createIntlMiddleware(routing);

export async function middleware(request: NextRequest) {
    // 1. Run the i18n routing middleware to get the base response
    const i18nResponse = handleI18nRouting(request);

    // 2. Pass the request and the i18n response to the Supabase session updater
    const response = await updateSession(request, i18nResponse);

    // 3. Analytics: Session & UTM tracking
    try {
        const searchParams = request.nextUrl.searchParams;

        // Check signed internal team activation query parameter (?internal=<exp>.<sig>)
        // Immediately strips `internal` from URL via 307 redirect with Referrer-Policy: no-referrer
        // so the token NEVER remains in address bar, referrer, browser history, or analytics.
        const internalParam = searchParams.get('internal');
        if (internalParam === '0') {
            const cleanUrl = request.nextUrl.clone();
            cleanUrl.searchParams.delete('internal');
            const redirectRes = NextResponse.redirect(cleanUrl, {
                status: 307,
                headers: {
                    'Cache-Control': 'no-store, private',
                    'Referrer-Policy': 'no-referrer',
                },
            });
            redirectRes.cookies.delete('vireyou_internal');
            return redirectRes;
        } else if (internalParam && await verifyInternalActivationToken(internalParam)) {
            const signedCookie = await createSignedInternalCookieValue();
            if (signedCookie) {
                const cleanUrl = request.nextUrl.clone();
                cleanUrl.searchParams.delete('internal');
                const redirectRes = NextResponse.redirect(cleanUrl, {
                    status: 307,
                    headers: {
                        'Cache-Control': 'no-store, private',
                        'Referrer-Policy': 'no-referrer',
                    },
                });
                redirectRes.cookies.set('vireyou_internal', signedCookie.value, {
                    maxAge: signedCookie.maxAge,
                    path: '/',
                    sameSite: 'lax',
                    httpOnly: true,
                    secure: process.env.NODE_ENV === 'production',
                });
                return redirectRes;
            }
        }

        // Check or generate session_id
        let sid = request.cookies.get('vireyou_sid')?.value;
        if (!sid) {
            sid = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
            response.cookies.set('vireyou_sid', sid, {
                maxAge: UTM_COOKIE_MAX_AGE_SECONDS, // 30 days
                path: '/',
                sameSite: 'lax',
                httpOnly: false
            });
        }

        // Last non-direct click (30 days):
        // - If URL carries any valid UTM parameter, atomically replace the ENTIRE UTM cookie set
        //   (deleting fields absent from the new campaign to prevent cross-campaign contamination).
        // - If URL has NO UTM parameters (direct / internal navigation), keep existing UTM cookies intact.
        if (hasIncomingUtmCampaign(searchParams)) {
            const incomingUtm = extractUtmFromSearchParams(searchParams);
            const utmEntries: Array<[string, string | null]> = [
                ['vireyou_utm_source', incomingUtm.utm_source],
                ['vireyou_utm_medium', incomingUtm.utm_medium],
                ['vireyou_utm_campaign', incomingUtm.utm_campaign],
                ['vireyou_utm_content', incomingUtm.utm_content],
            ];
            for (const [cookieName, val] of utmEntries) {
                if (val) {
                    response.cookies.set(cookieName, val, {
                        maxAge: UTM_COOKIE_MAX_AGE_SECONDS,
                        path: '/',
                        sameSite: 'lax',
                        httpOnly: false
                    });
                } else {
                    response.cookies.delete(cookieName);
                }
            }
        }
    } catch (e) {
        console.error('[MIDDLEWARE] Analytics cookie error:', e);
    }

    return response;
}

export const config = {
    // Match only internationalized pathnames
    // Add exclusions for static files, API routes, Next.js internals, etc.
    matcher: [
        "/",
        "/(ru|en)/:path*",
        "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"
    ]
};
