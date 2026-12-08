'use server'

import { revalidatePath } from 'next/cache'
import { cookies, headers } from 'next/headers'
import { redirect } from '@/i18n/routing'
import { createClient } from '@/utils/supabase/server'
import { normalizePortalUtm } from '@/lib/analytics/attribution'
import fs from 'fs';

const logPath = '/tmp/api-debug.log';

async function resolveOrigin(): Promise<string> {
    try {
        const hdrs = await headers();
        const host = hdrs.get('x-forwarded-host') || hdrs.get('host');
        if (host) {
            const proto = hdrs.get('x-forwarded-proto') || (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
            return `${proto}://${host}`;
        }
    } catch {
        // ignore header errors
    }
    return process.env.NEXT_PUBLIC_SITE_URL || 'https://vireyou.com';
}

function sanitizeNextPath(raw: FormDataEntryValue | null): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://')) return null;
    return trimmed;
}

export async function login(formData: FormData, locale: string) {
    const log = (msg: string) => fs.appendFileSync(logPath, `[${new Date().toISOString()}] AUTH LOGIN: ${msg}\n`);
    const supabase = await createClient()

    // type-casting here for convenience
    // in practice, you should validate your inputs
    const data = {
        email: formData.get('email') as string,
        password: formData.get('password') as string,
    }
    const rawNext = sanitizeNextPath(formData.get('next'));
    // Strip leading /{locale} for next-intl redirect helper
    const intlNext = rawNext ? rawNext.replace(/^\/(ru|en)(?=\/|$)/, '') || '/' : '/cabinet/lifestyle';

    log(`Attempt for email: ${data.email}`);
    const { error } = await supabase.auth.signInWithPassword(data)

    if (error) {
        log(`Error: ${error.message}`);
        return { success: false, error: error.message }
    }
    log(`Success`);

    revalidatePath('/', 'layout')
    redirect({ href: intlNext, locale })
}

export async function signup(formData: FormData) {
    const log = (msg: string) => fs.appendFileSync(logPath, `[${new Date().toISOString()}] AUTH SIGNUP: ${msg}\n`);
    const supabase = await createClient()

    const data = {
        email: formData.get('email') as string,
        password: formData.get('password') as string,
    }

    // Preserve portal UTM attribution inside Supabase auth user_metadata so it survives
    // cross-browser email confirmation (e.g. Instagram IAB -> Mail app -> Safari).
    let signupUtmMeta: Record<string, string> = {};
    try {
        const cookieStore = await cookies();
        const utm = normalizePortalUtm({
            utm_source: cookieStore.get('vireyou_utm_source')?.value || null,
            utm_medium: cookieStore.get('vireyou_utm_medium')?.value || null,
            utm_campaign: cookieStore.get('vireyou_utm_campaign')?.value || null,
            utm_content: cookieStore.get('vireyou_utm_content')?.value || null,
        });
        if (utm.utm_source) signupUtmMeta.utm_source = utm.utm_source;
        if (utm.utm_medium) signupUtmMeta.utm_medium = utm.utm_medium;
        if (utm.utm_campaign) signupUtmMeta.utm_campaign = utm.utm_campaign;
        if (utm.utm_content) signupUtmMeta.utm_content = utm.utm_content;
    } catch {
        // ignore cookie errors
    }

    const rawNext = sanitizeNextPath(formData.get('next'));
    const origin = await resolveOrigin();
    const callbackUrl = rawNext
        ? `${origin}/api/auth/callback?next=${encodeURIComponent(rawNext)}`
        : `${origin}/api/auth/callback`;

    log(`Attempt for email: ${data.email}`);
    const { error } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
            emailRedirectTo: callbackUrl,
            ...(Object.keys(signupUtmMeta).length > 0 ? { data: signupUtmMeta } : {}),
        }
    })

    if (error) {
        log(`Error: ${error.message}`);
        return { success: false, error: error.message }
    }

    log(`Success`);
    revalidatePath('/', 'layout')

    return { success: true, message: 'Check email to continue sign in process' }
}

export async function logout(locale: string) {
    const supabase = await createClient()
    await supabase.auth.signOut()

    revalidatePath('/', 'layout')
    redirect({ href: '/login', locale })
}

export async function resetPasswordForEmail(formData: FormData) {
    const log = (msg: string) => fs.appendFileSync(logPath, `[${new Date().toISOString()}] AUTH RESET: ${msg}\n`);
    const supabase = await createClient()
    const email = formData.get('email') as string

    log(`Attempt for email: ${email}`);
    const origin = await resolveOrigin();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${origin}/api/auth/callback?next=/update-password`,
    })

    if (error) {
        log(`Error: ${error.message}`);
        return { success: false, error: error.message }
    }

    log(`Success`);
    return { success: true, message: 'Password reset email sent' }
}

export async function updateUserPassword(formData: FormData) {
    const log = (msg: string) => fs.appendFileSync(logPath, `[${new Date().toISOString()}] AUTH UPDATE PWD: ${msg}\n`);
    const supabase = await createClient()
    const password = formData.get('password') as string

    log(`Attempt to update password`);
    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
        log(`Error: ${error.message}`);
        return { success: false, error: error.message }
    }

    log(`Success`);
    return { success: true }
}
