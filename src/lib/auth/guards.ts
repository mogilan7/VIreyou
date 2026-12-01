import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';
import { cookies } from 'next/headers';
import { normalizePortalUtm } from '@/lib/analytics/attribution';

/**
 * Ensures the caller has a valid Supabase Auth session and a corresponding User record in Prisma.
 * Match is strictly performed by `id: authUser.id`.
 * Throws an Error if unauthenticated or record does not exist.
 */
export async function requireUser() {
    const supabase = await createClient();
    const { data: { user: authUser }, error } = await supabase.auth.getUser();

    if (error || !authUser) {
        throw new Error('Unauthorized: Authentication required');
    }

    let dbUser = await prisma.user.findUnique({
        where: { id: authUser.id }
    });

    if (!dbUser && authUser.email) {
        const emailLower = authUser.email.toLowerCase().trim();

        // 1. Refuse internal / synthetic bot email domain
        if (emailLower.endsWith('@vireyou.com')) {
            throw new Error('Unauthorized: invalid registration domain');
        }

        // 2. Only allow auto-creation if email was confirmed
        if (!authUser.email_confirmed_at) {
            throw new Error('Unauthorized: email confirmation required');
        }

        // 3. Prevent account hijacking: do NOT return someone else's record by email
        const conflictUser = await prisma.user.findUnique({
            where: { email: authUser.email }
        });
        if (conflictUser) {
            throw new Error('Account conflict: linking required');
        }

        // 4. Preserve portal UTM & referral attribution from cookies on auto-provisioning
        let utm = { utm_source: null as string | null, utm_medium: null as string | null, utm_campaign: null as string | null, utm_content: null as string | null };
        let referrerId: string | null = null;
        try {
            const cookieStore = await cookies();
            utm = normalizePortalUtm({
                utm_source: cookieStore.get('vireyou_utm_source')?.value || null,
                utm_medium: cookieStore.get('vireyou_utm_medium')?.value || null,
                utm_campaign: cookieStore.get('vireyou_utm_campaign')?.value || null,
                utm_content: cookieStore.get('vireyou_utm_content')?.value || null,
            });
            const referralCode = cookieStore.get('referral_code')?.value;
            if (referralCode && referralCode !== authUser.id) {
                const referrer = await prisma.user.findUnique({ where: { id: referralCode } });
                if (referrer) referrerId = referrer.id;
            }
        } catch {
            // cookies() may be unavailable outside request context
        }
        if (!utm.utm_source && authUser.user_metadata) {
            utm = normalizePortalUtm({
                utm_source: authUser.user_metadata.utm_source || null,
                utm_medium: authUser.user_metadata.utm_medium || null,
                utm_campaign: authUser.user_metadata.utm_campaign || null,
                utm_content: authUser.user_metadata.utm_content || null,
            });
        }

        dbUser = await prisma.user.create({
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
    }

    if (!dbUser) {
        throw new Error('Unauthorized: User record not found in database');
    }

    return dbUser;
}

/**
 * Ensures the caller is authenticated and holds one of the specified roles.
 * Example: `await requireRole('admin')` or `await requireRole('admin', 'specialist')`.
 */
export async function requireRole(...roles: string[]) {
    const dbUser = await requireUser();

    if (!roles.includes(dbUser.role)) {
        throw new Error(`Forbidden: insufficient permissions. Required: [${roles.join(', ')}]`);
    }

    return dbUser;
}

