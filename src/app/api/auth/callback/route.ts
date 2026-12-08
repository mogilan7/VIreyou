import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';
import { normalizePortalUtm, buildPortalToBotUrl } from '@/lib/analytics/attribution';
import { verifySignedInternalCookie } from '@/lib/analytics/internal-auth';

export async function GET(request: Request) {
    const { searchParams, origin } = new URL(request.url);
    const code = searchParams.get('code');
    const rawNext = searchParams.get('next') ?? '/cabinet';
    const next = (rawNext.startsWith('/') && !rawNext.startsWith('//')) ? rawNext : '/cabinet';

    if (code) {
        const supabase = await createClient();
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) {
            const cookieStore = await cookies();
            let utm = normalizePortalUtm({
                utm_source: cookieStore.get('vireyou_utm_source')?.value || null,
                utm_medium: cookieStore.get('vireyou_utm_medium')?.value || null,
                utm_campaign: cookieStore.get('vireyou_utm_campaign')?.value || null,
                utm_content: cookieStore.get('vireyou_utm_content')?.value || null,
            });
            const isInternal = await verifySignedInternalCookie(cookieStore.get('vireyou_internal')?.value);
            const sid = cookieStore.get('vireyou_sid')?.value || null;

            // Синхронизируем нового подтверждённого пользователя в public."User" с сохранением UTM до редиректа
            try {
                const { data: { user: authUser } } = await supabase.auth.getUser();
                // Fallback к user_metadata (если письмо открыто в другом браузере без кук)
                if (!utm.utm_source && authUser?.user_metadata) {
                    utm = normalizePortalUtm({
                        utm_source: authUser.user_metadata.utm_source || null,
                        utm_medium: authUser.user_metadata.utm_medium || null,
                        utm_campaign: authUser.user_metadata.utm_campaign || null,
                        utm_content: authUser.user_metadata.utm_content || null,
                    });
                }
                if (authUser && authUser.email && authUser.email_confirmed_at) {
                    const emailLower = authUser.email.toLowerCase().trim();
                    if (!emailLower.endsWith('@vireyou.com')) {
                        const existingById = await prisma.user.findUnique({ where: { id: authUser.id } });
                        if (!existingById) {
                            const conflictUser = await prisma.user.findUnique({ where: { email: authUser.email } });
                            if (!conflictUser) {
                                const referralCode = cookieStore.get('referral_code')?.value;
                                let referrerId: string | null = null;
                                if (referralCode && referralCode !== authUser.id) {
                                    const referrer = await prisma.user.findUnique({ where: { id: referralCode } });
                                    if (referrer) referrerId = referrer.id;
                                }

                                await prisma.user.create({
                                    data: {
                                        id: authUser.id,
                                        email: authUser.email,
                                        role: 'client',
                                        full_name: authUser.user_metadata?.full_name || 'Пользователь',
                                        balance: 0,
                                        referrer_id: referrerId,
                                        utm_source: utm.utm_source,
                                        utm_medium: utm.utm_medium,
                                        utm_campaign: utm.utm_campaign,
                                        utm_content: utm.utm_content,
                                    }
                                });

                                // Логируем факт регистрации на портале для сквозной воронки
                                await prisma.analyticsEvent.create({
                                    data: {
                                        event: 'portal_signup',
                                        user_id: authUser.id,
                                        session_id: sid || `web_${authUser.id}`,
                                        source: 'portal',
                                        utm_source: utm.utm_source,
                                        utm_medium: utm.utm_medium,
                                        utm_campaign: utm.utm_campaign,
                                        utm_content: utm.utm_content,
                                        path: '/api/auth/callback',
                                        meta: {
                                            method: 'email',
                                            ...(isInternal ? { is_internal: true } : {})
                                        }
                                    }
                                }).catch(() => {});
                            }
                        }
                    }
                }
            } catch (syncErr) {
                console.warn('[AUTH CALLBACK] User sync / attribution warning:', syncErr);
            }

            const forwardedHost = request.headers.get('x-forwarded-host');
            const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
            const requestOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : origin;
            const siteUrl = requestOrigin || process.env.NEXT_PUBLIC_SITE_URL || origin;

            if (next === '/cabinet') {
                // Сохраняем маркетинговую атрибуцию при переходе в Telegram-бот (без PII)
                const botUrl = buildPortalToBotUrl('auth', utm);
                return NextResponse.redirect(botUrl);
            }

            return NextResponse.redirect(`${siteUrl}${next}`);
        }
    }

    // If there's no code or an error occurred, redirect to login page with an error
    const forwardedHost = request.headers.get('x-forwarded-host');
    const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
    const siteUrl = (forwardedHost ? `${forwardedProto}://${forwardedHost}` : origin) || process.env.NEXT_PUBLIC_SITE_URL || origin;
    return NextResponse.redirect(`${siteUrl}/login?error=auth_callback_failed`);
}
