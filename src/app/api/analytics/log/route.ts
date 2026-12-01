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

function sanitizeMeta(rawMeta: any): Record<string, any> {
    if (!rawMeta || typeof rawMeta !== 'object' || Array.isArray(rawMeta)) {
        return {};
    }
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawMeta)) {
        if (typeof v === 'string' && isSensitiveValue(v)) {
            clean[k] = '[redacted]';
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

        if (!event) {
            return NextResponse.json({ error: 'Missing event' }, { status: 400 });
        }

        // 1. Resolve user if authenticated
        let userId: string | null = null;
        try {
            const supabase = await createClient();
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                userId = user.id;
            }
        } catch {
            // Ignore auth error for anon
        }

        // 2. Resolve session ID from cookies or body
        const sidCookie = req.cookies.get('vireyou_sid')?.value;
        const sessionId = body.session_id || sidCookie || crypto.randomUUID();

        // 3. Resolve UTM parameters atomically:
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

        const normalizedUtm = normalizePortalUtm(rawUtm);
        const source = body.source || 'portal';

        // Check internal / test traffic flag (cookie, body, meta, known team user_id)
        const isInternalCookie = req.cookies.get('vireyou_internal')?.value === '1';
        const isTestFlag = body.is_test === true || meta?.is_test === true;
        let isInternal = isInternalCookie || isTestFlag || body.is_internal === true || meta?.is_internal === true;
        if (!isInternal && userId && isInternalUserId(userId)) {
            isInternal = true;
        }

        const safeMeta = sanitizeMeta(meta);
        const eventMeta = {
            ...safeMeta,
            ...(isInternal ? { is_internal: true } : {}),
            ...(isTestFlag ? { is_test: true } : {}),
        };

        // 4. Record event in AnalyticsEvent
        const record = await prisma.analyticsEvent.create({
            data: {
                event: String(event).trim(),
                user_id: userId,
                session_id: sessionId,
                source: source,
                utm_source: normalizedUtm.utm_source,
                utm_medium: normalizedUtm.utm_medium,
                utm_campaign: normalizedUtm.utm_campaign,
                utm_content: normalizedUtm.utm_content,
                path: path || null,
                meta: eventMeta
            }
        });

        const res = NextResponse.json({ success: true, id: record.id, session_id: sessionId });

        // Ensure session cookie is saved
        if (!sidCookie) {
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
