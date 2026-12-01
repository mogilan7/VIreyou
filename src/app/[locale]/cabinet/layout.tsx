import { redirect } from '@/i18n/routing';
import { createClient } from '@/utils/supabase/server';
import { DashboardThemeProvider, ThemeWrapper } from '@/components/dashboard/ThemeContext';
import prisma from '@/lib/prisma';
import React from 'react';
import { cookies } from 'next/headers';
import { TelegramAutoLinker } from '@/components/dashboard/TelegramAutoLinker';
import { normalizePortalUtm } from '@/lib/analytics/attribution';

export default async function CabinetLayout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // If no user, redirect to login
    if (!user) {
        redirect({ href: '/login', locale });
    }

    // Sync with Prisma: Ensure a user record exists in the database strictly by user.id
    const dbUser = await prisma.user.findUnique({
        where: { id: user.id }
    });

    if (!dbUser && user.email) {
        const emailLower = user.email.toLowerCase().trim();
        if (emailLower.endsWith('@vireyou.com')) {
            redirect({ href: '/login?error=invalid_registration_domain', locale });
        }

        if (!user.email_confirmed_at) {
            redirect({ href: '/login?error=email_not_confirmed', locale });
        }

        const conflictUser = await prisma.user.findUnique({
            where: { email: user.email }
        });
        if (conflictUser) {
            redirect({ href: '/login?error=account_conflict_linking_required', locale });
        }

        console.log(`[AUTH] Syncing new verified user to Prisma: ${user.email}`);
        
        // Check for referral code in cookies
        const cookieStore = await cookies();
        const referralCode = cookieStore.get('referral_code')?.value;
        let referrerId = null;

        if (referralCode && referralCode !== user.id) {
            const referrer = await prisma.user.findUnique({
                where: { id: referralCode }
            });
            if (referrer) {
                referrerId = referrer.id;
                console.log(`[AUTH] Setting referrer ${referrerId} for new user ${user.email}`);
            }
        }

        const cookieUtm = normalizePortalUtm({
            utm_source: cookieStore.get('vireyou_utm_source')?.value || null,
            utm_medium: cookieStore.get('vireyou_utm_medium')?.value || null,
            utm_campaign: cookieStore.get('vireyou_utm_campaign')?.value || null,
            utm_content: cookieStore.get('vireyou_utm_content')?.value || null,
        });
        const utm = cookieUtm.utm_source ? cookieUtm : normalizePortalUtm({
            utm_source: user.user_metadata?.utm_source || null,
            utm_medium: user.user_metadata?.utm_medium || null,
            utm_campaign: user.user_metadata?.utm_campaign || null,
            utm_content: user.user_metadata?.utm_content || null,
        });

        await prisma.user.create({
            data: {
                id: user.id,
                email: user.email,
                role: 'client',
                full_name: user.user_metadata?.full_name || 'Пользователь',
                balance: 0,
                language: locale,
                referrer_id: referrerId,
                utm_source: utm.utm_source,
                utm_medium: utm.utm_medium,
                utm_campaign: utm.utm_campaign,
                utm_content: utm.utm_content
            }
        });
    } else if (dbUser) {
        // If user exists but has no referrer, check if we have a referral code in cookies
        if (!dbUser.referrer_id) {
            const cookieStore = await cookies();
            const referralCode = cookieStore.get('referral_code')?.value;
            
            if (referralCode && referralCode !== dbUser.id) {
                const referrer = await prisma.user.findUnique({
                    where: { id: referralCode }
                });
                if (referrer && referrer.id !== dbUser.id) {
                    console.log(`[AUTH] Updating referrer ${referrer.id} for existing user ${dbUser.email}`);
                    await prisma.user.update({
                        where: { id: dbUser.id },
                        data: { referrer_id: referrer.id }
                    });
                }
            }
        }
    }

    return (
        <DashboardThemeProvider>
            <ThemeWrapper>
                <div className="min-h-screen font-sans w-full">
                    <div className="flex w-full">
                        <TelegramAutoLinker />
                        {children}
                    </div>
                </div>
            </ThemeWrapper>
        </DashboardThemeProvider>
    );
}
