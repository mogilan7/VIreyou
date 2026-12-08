import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';
import crypto from 'crypto';
import { isInternalUserId } from '@/config/internal-traffic';
import {
    normalizePortalUtm,
    isSensitiveValue,
    UTM_COOKIE_MAX_AGE_SECONDS,
} from '@/lib/analytics/attribution';
import {
    verifySignedInternalCookie,
    verifyServerTestHarnessToken,
} from '@/lib/analytics/internal-auth';
import { classifyPortalTraffic } from '@/lib/analytics/bot-classifier';
import { isFreeToolsPrivacyScope, normalizeToolsPrivacyPath } from '@/lib/free-tools/privacy';

// Служебные ключи, которые публичный клиент НЕ имеет права подделывать через body/meta
const RESERVED_SERVER_META_KEYS = new Set([
    'is_internal',
    'is_test',
    'payload_kind',
    'traffic_class',
    'bot_signals',
    'is_in_app_browser',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function scrubSecretQueryParams(raw: string): string {
    return raw.replace(/([?&])(internal|t|token|code)=[^&#\s]*/gi, '$1$2=[redacted]');
}

function sanitizeClientMeta(rawMeta: any): Record<string, any> {
    if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
        return {};
    }
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawMeta)) {
        if (RESERVED_SERVER_META_KEYS.has(k)) {
            continue; // Никогда не принимаем служебные флаги исключения от клиента
        }
        if (typeof v === 'string') {
            if (isSensitiveValue(v)) {
                clean[k] = '[redacted]';
            } else {
                clean[k] = scrubSecretQueryParams(v);
            }
        } else {
            clean[k] = v;
        }
    }
    return clean;
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json().catch(() => ({}));
        const { event, path, meta } = body;

        if (!event || typeof event !== 'string') {
            return NextResponse.json({ error: 'Missing event' }, { status: 400 });
        }

        // 1. Resolve authenticated user (and admin role) strictly on server
        let userId: string | null = null;
        let isAdminUser = false;
        try {
            const supabase = await createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                userId = user.id;
                if (!isInternalUserId(userId)) {
                    const dbUser = await prisma.user.findUnique({
                        where: { id: userId },
                        select: { role: true }
                    });
                    isAdminUser = dbUser?.role === 'admin';
                }
            }
        } catch {
            // Ignore auth error for anonymous visitors
        }

        // 2. Determine internal / test flags STRICTLY on server (never from public client body/meta)
        const internalCookieVal = req.cookies.get('vireyou_internal')?.value;
        const hasValidInternalCookie = await verifySignedInternalCookie(internalCookieVal);
        const testHeaderToken = req.headers.get('x-vireyou-test-token');
        const hasValidTestHeader = await verifyServerTestHarnessToken(testHeaderToken);

        const isInternal = Boolean(
            hasValidInternalCookie ||
            hasValidTestHeader ||
            isAdminUser ||
            (userId && isInternalUserId(userId))
        );
        const isTestFlag = Boolean(hasValidTestHeader && (body.is_test === true || meta?.is_test === true));

        // 3. Resolve session ID securely:
        //    - Always prefer server-set cookie `vireyou_sid` over body.session_id to prevent session poisoning.
        //    - Only accept non-UUID / `test_*` session_id when server test header is verified.
        const sidCookie = req.cookies.get('vireyou_sid')?.value;
        let sessionId: string;
        if (hasValidTestHeader && typeof body.session_id === 'string' && body.session_id.trim()) {
            sessionId = body.session_id.trim().slice(0, 128);
        } else if (sidCookie && UUID_RE.test(sidCookie)) {
            sessionId = sidCookie;
        } else if (typeof body.session_id === 'string' && UUID_RE.test(body.session_id)) {
            sessionId = body.session_id;
        } else {
            sessionId = crypto.randomUUID();
        }

        // 4. Resolve UTM parameters atomically:
        //    - If body explicitly sends a new URL UTM set (utm_explicit: true), use ONLY the body set
        //      so missing fields do NOT fall back to stale cookies.
        //    - Otherwise read from cookies (last non-direct click, 30 days) with optional body overrides.
        const rawUtm = body.utm_explicit === true
            ? {
                utm_source: body.utm_source ?? null,
                utm_medium: body.utm_medium ?? null,
                utm_campaign: body.utm_campaign ?? null,
                utm_content: body.utm_content ?? null,
            }
            : {
                utm_source: body.utm_source ?? req.cookies.get('vireyou_utm_source')?.value ?? null,
                utm_medium: body.utm_medium ?? req.cookies.get('vireyou_utm_medium')?.value ?? null,
                utm_campaign: body.utm_campaign ?? req.cookies.get('vireyou_utm_campaign')?.value ?? null,
                utm_content: body.utm_content ?? req.cookies.get('vireyou_utm_content')?.value ?? null,
            };

        const eventName = event.trim().slice(0, 64);
        // DEV-TOOLS-001.7: free tools section is analysed only as anonymous aggregates
        const toolsPrivacy = isFreeToolsPrivacyScope(eventName, path);
        const normalizedUtm = toolsPrivacy
            ? { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null }
            : normalizePortalUtm(rawUtm);
        const source = 'portal'; // Public web endpoint always logs destination='portal'

        const safeMeta = sanitizeClientMeta(meta);

        // Non-destructive traffic classification for portal_visit (never drops real Instagram users)
        let trafficClassificationMeta: Record<string, any> = {};
        if (eventName === 'portal_visit') {
            const classification = classifyPortalTraffic({
                userAgent: typeof safeMeta.userAgent === 'string' ? safeMeta.userAgent : req.headers.get('user-agent'),
                referrer: typeof safeMeta.referrer === 'string' ? safeMeta.referrer : req.headers.get('referer'),
                utmSource: normalizedUtm.utm_source,
                webdriver: safeMeta.webdriver === true,
            });
            trafficClassificationMeta = {
                traffic_class: classification.traffic_class,
                ...(classification.is_in_app_browser ? { is_in_app_browser: true } : {}),
                ...(classification.bot_signals.length > 0 ? { bot_signals: classification.bot_signals } : {}),
            };
        }

        const eventMeta = {
            ...safeMeta,
            ...trafficClassificationMeta,
            ...(isInternal ? { is_internal: true } : {}),
            ...(isTestFlag ? { is_test: true } : {}),
        };

        // 5. Record event in AnalyticsEvent
        const record = await prisma.analyticsEvent.create({
            data: {
                event: eventName,
                user_id: toolsPrivacy ? null : userId,
                session_id: toolsPrivacy ? crypto.randomUUID() : sessionId,
                source,
                utm_source: normalizedUtm.utm_source,
                utm_medium: normalizedUtm.utm_medium,
                utm_campaign: normalizedUtm.utm_campaign,
                utm_content: normalizedUtm.utm_content,
                path: toolsPrivacy
                    ? normalizeToolsPrivacyPath(path)
                    : (typeof path === 'string' ? scrubSecretQueryParams(path).slice(0, 256) : null),
                meta: eventMeta
            }
        });

        const res = NextResponse.json({ success: true, id: record.id, session_id: sessionId });

        // Ensure session cookie is saved
        if (!sidCookie && !toolsPrivacy) {
            res.cookies.set('vireyou_sid', sessionId, {
                maxAge: UTM_COOKIE_MAX_AGE_SECONDS,
                path: '/',
                sameSite: 'lax',
                httpOnly: false
            });
        }

        return res;
    } catch (error: any) {
        console.error('[ANALYTICS API] Error logging event:', error);
        return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
    }
}
