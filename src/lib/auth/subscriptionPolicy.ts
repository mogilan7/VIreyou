export const FREE_DIAGNOSTIC_SLUGS = new Set<string>([
    'energy',
    'protein',
    'bio-age',
    'water',
]);

export const PREMIUM_DIAGNOSTIC_SLUGS = new Set<string>([
    'score',
    'mini-cog',
    'circadian',
    'insomnia',
    'alcohol',
    'nicotine',
    'sarc-f',
    'systemic-bio-age',
    'greene-scale',
    'ipss',
    'mief-5',
    'functional-bio-age',
    'functional-reserve',
]);

const TEST_TYPE_ALIASES: Record<string, string> = {
    'RU-AUDIT': 'alcohol',
    'ru-audit': 'alcohol',
};

export const TRIAL_DURATION_DAYS = 3;

export type AccessTier =
    | 'guest'
    | 'free'
    | 'trial'
    | 'pro'
    | 'expired'
    | 'admin'
    | 'specialist';

export interface SubscriptionUserLike {
    id?: string;
    role?: string | null;
    subscription_expires_at?: Date | string | null;
    created_at?: Date | string | null;
}

export interface SubscriptionAccessResult {
    authenticated: boolean;
    hasPremiumAccess: boolean;
    hasTestAccess: boolean;
    tier: AccessTier;
    expiresAt: string | null;
    trialEndsAt: string | null;
}

export function normalizeDiagnosticSlug(slugOrTestType: string): string {
    const trimmed = String(slugOrTestType || '').trim();
    if (!trimmed) return '';
    return TEST_TYPE_ALIASES[trimmed] || trimmed.toLowerCase();
}

export function isPremiumDiagnostic(slugOrTestType: string): boolean {
    const normalized = normalizeDiagnosticSlug(slugOrTestType);
    if (!normalized || FREE_DIAGNOSTIC_SLUGS.has(normalized)) {
        return false;
    }
    return PREMIUM_DIAGNOSTIC_SLUGS.has(normalized);
}

export function evaluateSubscriptionAccess(
    user: SubscriptionUserLike | null | undefined,
    now: Date = new Date()
): Omit<SubscriptionAccessResult, 'hasTestAccess'> {
    if (!user) {
        return {
            authenticated: false,
            hasPremiumAccess: false,
            tier: 'guest',
            expiresAt: null,
            trialEndsAt: null,
        };
    }

    const role = String(user.role || '').toLowerCase();
    if (role === 'admin' || role === 'employee') {
        return {
            authenticated: true,
            hasPremiumAccess: true,
            tier: 'admin',
            expiresAt: user.subscription_expires_at ? new Date(user.subscription_expires_at).toISOString() : null,
            trialEndsAt: null,
        };
    }

    if (role === 'specialist') {
        return {
            authenticated: true,
            hasPremiumAccess: true,
            tier: 'specialist',
            expiresAt: user.subscription_expires_at ? new Date(user.subscription_expires_at).toISOString() : null,
            trialEndsAt: null,
        };
    }

    const nowMs = now.getTime();
    const expDate = user.subscription_expires_at ? new Date(user.subscription_expires_at) : null;
    const expMs = expDate && !Number.isNaN(expDate.getTime()) ? expDate.getTime() : null;

    if (expMs !== null && expMs > nowMs) {
        return {
            authenticated: true,
            hasPremiumAccess: true,
            tier: 'pro',
            expiresAt: expDate!.toISOString(),
            trialEndsAt: null,
        };
    }

    // Explicitly expired paid subscription takes precedence over created_at trial window
    if (expMs !== null && expMs <= nowMs) {
        return {
            authenticated: true,
            hasPremiumAccess: false,
            tier: 'expired',
            expiresAt: expDate!.toISOString(),
            trialEndsAt: null,
        };
    }

    // 3-day onboarding trial for newly registered accounts with no prior subscription expiration
    const createdDate = user.created_at ? new Date(user.created_at) : null;
    if (createdDate && !Number.isNaN(createdDate.getTime())) {
        const trialEndMs = createdDate.getTime() + TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
        if (nowMs <= trialEndMs) {
            return {
                authenticated: true,
                hasPremiumAccess: true,
                tier: 'trial',
                expiresAt: null,
                trialEndsAt: new Date(trialEndMs).toISOString(),
            };
        }
    }

    return {
        authenticated: true,
        hasPremiumAccess: false,
        tier: 'free',
        expiresAt: null,
        trialEndsAt: null,
    };
}

export function canAccessDiagnostic(
    user: SubscriptionUserLike | null | undefined,
    slugOrTestType: string,
    grantedTestIds: string[] = [],
    now: Date = new Date()
): SubscriptionAccessResult {
    const base = evaluateSubscriptionAccess(user, now);
    const normalized = normalizeDiagnosticSlug(slugOrTestType);

    if (!isPremiumDiagnostic(normalized)) {
        return { ...base, hasTestAccess: true };
    }

    if (base.hasPremiumAccess) {
        return { ...base, hasTestAccess: true };
    }

    const normalizedGrants = new Set(grantedTestIds.map(normalizeDiagnosticSlug));
    const hasGrant = normalizedGrants.has(normalized);
    return { ...base, hasTestAccess: hasGrant };
}

export function getSidebarPlanLabel(
    tier: AccessTier | null | undefined,
    locale: string,
    dbRole?: string | null
): string {
    const isRu = locale === 'ru';
    const role = String(dbRole || '').toLowerCase();

    if (role === 'employee') {
        return isRu ? 'Сотрудник' : 'Staff';
    }
    switch (tier) {
        case 'admin':
            return isRu ? 'Администратор' : 'Admin';
        case 'specialist':
            return isRu ? 'Специалист' : 'Specialist';
        case 'pro':
            return isRu ? 'Премиум план' : 'Premium Plan';
        case 'trial':
            return isRu ? 'Пробный период' : 'Trial Period';
        case 'expired':
            return isRu ? 'Подписка истекла' : 'Subscription Expired';
        case 'free':
        case 'guest':
        default:
            return isRu ? 'Бесплатный план' : 'Free Plan';
    }
}
