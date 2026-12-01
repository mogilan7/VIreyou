"use client";

import {
    extractUtmFromSearchParams,
    hasIncomingUtmCampaign,
    normalizePortalUtm,
    type AttributionFields,
} from '@/lib/analytics/attribution';

export function getCookie(name: string): string | null {
    if (typeof document === 'undefined') return null;
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) {
        const raw = parts.pop()?.split(';').shift() || null;
        if (!raw) return null;
        try {
            return decodeURIComponent(raw);
        } catch {
            return raw;
        }
    }
    return null;
}

/**
 * Возвращает текущие UTM-метки из URL (приоритет, важно для IAB Instagram)
 * или из cookies (30-дневное окно last non-direct click).
 */
export function getCurrentPortalUtm(): AttributionFields {
    if (typeof window === 'undefined') {
        return { utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null };
    }
    const urlParams = new URLSearchParams(window.location.search);
    if (hasIncomingUtmCampaign(urlParams)) {
        return extractUtmFromSearchParams(urlParams);
    }
    return normalizePortalUtm({
        utm_source: getCookie('vireyou_utm_source'),
        utm_medium: getCookie('vireyou_utm_medium'),
        utm_campaign: getCookie('vireyou_utm_campaign'),
        utm_content: getCookie('vireyou_utm_content'),
    });
}

export async function trackEvent(
    event: string,
    meta: Record<string, any> = {},
    source: string = 'portal',
    utmOverride?: Partial<AttributionFields>
) {
    if (typeof window === 'undefined') return;

    try {
        const path = window.location.pathname;
        const sid = getCookie('vireyou_sid') || '';
        const isInternal = getCookie('vireyou_internal') === '1' || new URLSearchParams(window.location.search).get('internal') === '1';

        const urlParams = new URLSearchParams(window.location.search);
        const urlUtm = hasIncomingUtmCampaign(urlParams) ? extractUtmFromSearchParams(urlParams) : null;
        const resolvedUtm = utmOverride ? normalizePortalUtm(utmOverride) : urlUtm;

        await fetch('/api/analytics/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                event,
                path,
                source,
                meta: isInternal ? { ...meta, is_internal: true } : meta,
                is_internal: isInternal,
                session_id: sid,
                ...(resolvedUtm ? {
                    utm_source: resolvedUtm.utm_source,
                    utm_medium: resolvedUtm.utm_medium,
                    utm_campaign: resolvedUtm.utm_campaign,
                    utm_content: resolvedUtm.utm_content,
                    utm_explicit: true,
                } : {})
            }),
            keepalive: true
        });
    } catch (e) {
        console.warn('[ANALYTICS] Failed to send event:', event, e);
    }
}

export function trackPortalVisit() {
    if (typeof window === 'undefined') return;
    const visitedKey = 'vireyou_portal_visited';
    const utmSigKey = 'vireyou_portal_last_utm_sig';

    const urlParams = new URLSearchParams(window.location.search);
    const hasIncomingUtm = hasIncomingUtmCampaign(urlParams);
    const incomingUtm = hasIncomingUtm ? extractUtmFromSearchParams(urlParams) : null;
    const incomingSig = incomingUtm
        ? `${incomingUtm.utm_source || ''}|${incomingUtm.utm_medium || ''}|${incomingUtm.utm_campaign || ''}|${incomingUtm.utm_content || ''}`
        : '';

    const alreadyVisited = Boolean(sessionStorage.getItem(visitedKey));
    const prevUtmSig = sessionStorage.getItem(utmSigKey) || '';

    // Записываем portal_visit:
    // 1) при первом заходе в текущей вкладке;
    // 2) при переходе по НОВОЙ UTM-ссылке в уже открытой вкладке (T19).
    const shouldTrack = !alreadyVisited || (hasIncomingUtm && incomingSig !== prevUtmSig);

    if (shouldTrack) {
        sessionStorage.setItem(visitedKey, '1');
        if (hasIncomingUtm) {
            sessionStorage.setItem(utmSigKey, incomingSig);
        }
        trackEvent(
            'portal_visit',
            {
                referrer: document.referrer || null,
                userAgent: navigator.userAgent,
                ...(alreadyVisited && hasIncomingUtm ? { repeat_tab_utm_visit: true } : {})
            },
            'portal',
            incomingUtm || undefined
        );
    }
}

export function trackTestStart(testType: string) {
    trackEvent('test_start', { testType });
}

export function trackTestComplete(testType: string, score: number | null, interpretation: string | null, isAnonymous: boolean) {
    trackEvent('test_complete', {
        testType,
        score,
        interpretation,
        is_anonymous: isAnonymous
    });
}

export function trackPaywallView(location: string) {
    trackEvent('paywall_view', { location });
}

export function trackCheckoutClick(plan: string, method: string, amount: number) {
    trackEvent('checkout_click', { plan, method, amount });
}
