import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';
import {
    canAccessDiagnostic,
    evaluateSubscriptionAccess,
    type SubscriptionAccessResult,
} from './subscriptionPolicy';

export * from './subscriptionPolicy';

/**
 * Centralized server-side subscription & diagnostic access check.
 * Looks up User strictly by `authUser.id` (matching `requireUser()`).
 */
export async function getServerSubscriptionAccess(
    testSlug?: string
): Promise<SubscriptionAccessResult> {
    const supabase = await createClient();
    const { data: { user: authUser } } = await supabase.auth.getUser();

    if (!authUser) {
        return testSlug
            ? canAccessDiagnostic(null, testSlug)
            : { ...evaluateSubscriptionAccess(null), hasTestAccess: false };
    }

    const dbUser = await prisma.user.findUnique({
        where: { id: authUser.id },
        select: {
            id: true,
            role: true,
            subscription_expires_at: true,
            created_at: true,
            accessPermissions: {
                select: { test_id: true },
            },
        },
    });

    if (!dbUser) {
        return testSlug
            ? canAccessDiagnostic(null, testSlug)
            : { ...evaluateSubscriptionAccess(null), hasTestAccess: false };
    }

    const grantedTestIds = (dbUser.accessPermissions || []).map((p) => p.test_id);
    if (testSlug) {
        return canAccessDiagnostic(dbUser, testSlug, grantedTestIds);
    }

    const base = evaluateSubscriptionAccess(dbUser);
    return { ...base, hasTestAccess: base.hasPremiumAccess };
}
