'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import prisma from '@/lib/prisma'
import { requireUser } from '@/lib/auth/guards'
import { canAccessDiagnostic, isPremiumDiagnostic } from '@/lib/auth/subscription'

export async function saveTestResult({
    testType,
    score,
    interpretation,
    rawData
}: {
    testType: string
    score: number
    interpretation: string
    rawData: any
}) {
    const supabase = await createClient()

    // 1. Get current authenticated user strictly from session
    const user = await requireUser();

    // 1a. Centralized server-side paywall enforcement for premium diagnostics (UX-002.2)
    if (isPremiumDiagnostic(testType)) {
        const granted = await prisma.accessPermission.findMany({
            where: { user_id: user.id },
            select: { test_id: true }
        });
        const access = canAccessDiagnostic(user, testType, granted.map((g) => g.test_id));
        if (!access.hasTestAccess) {
            return {
                success: false,
                code: 'SUBSCRIPTION_REQUIRED',
                error: 'Для сохранения результатов премиум-диагностики требуется активная подписка.'
            };
        }
    }

    // 1b. Server-side deduplication window (UX-005): prevent accidental duplicate inserts
    //     on rapid double-clicks / retries within 15 seconds for identical test snapshot
    try {
        const recentCutoff = new Date(Date.now() - 15_000).toISOString();
        const { data: recentRows } = await supabase
            .from('test_results')
            .select('id, score, interpretation')
            .eq('user_id', user.id)
            .eq('test_type', testType)
            .gte('created_at', recentCutoff)
            .order('created_at', { ascending: false })
            .limit(3);

        const isDuplicate = Array.isArray(recentRows) && recentRows.some(
            (r: any) => Number(r.score) === Number(score) && String(r.interpretation || '') === String(interpretation || '')
        );
        if (isDuplicate) {
            return { success: true, deduplicated: true };
        }
    } catch (dedupErr) {
        console.warn('[saveTestResult] Dedup pre-check skipped:', dedupErr);
    }

    // 2. Insert test result strictly bound to authenticated user.id
    const { error } = await supabase
        .from('test_results')
        .insert({
            user_id: user.id,
            test_type: testType,
            score: score,
            interpretation: interpretation,
            raw_data: rawData
        })

    if (error) {
        console.error('Error saving test result:', error)
        return { success: false, error: 'Не удалось сохранить результат. Попробуйте ещё раз.' }
    }

    // 3. If this is the energy test, update the user profile too
    if (testType === 'energy' && rawData && rawData.results) {
        try {
            let activityString = rawData.activity?.toString();
            // Optional: Map numeric multipliers back to string keys if needed by bot.
            // But if it's already a string or number, just store it.
            if (activityString === '1.2') activityString = 'sedentary';
            if (activityString === '1.375') activityString = 'light';
            if (activityString === '1.55') activityString = 'moderate';
            if (activityString === '1.725') activityString = 'active';
            if (activityString === '1.9') activityString = 'very_active';

            await prisma.user.update({
                where: { id: user.id },
                data: {
                    gender: rawData.gender,
                    age: rawData.age,
                    weight: rawData.weight,
                    height: rawData.height,
                    activity_level: activityString,
                    goal: rawData.goal,
                    target_calories: rawData.results.targetCalories,
                    target_protein: rawData.results.macros.protein,
                    target_fat: rawData.results.macros.fats,
                    target_carbs: rawData.results.macros.carbs
                }
            })
        } catch (updateError) {
            console.error('Failed to update user profile with energy results:', updateError);
        }
    }

    // 4. Update water target
    if (testType === 'water' && score) {
        try {
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    target_water: score
                }
            })
        } catch (updateError) {
            console.error('Failed to update user profile with water results:', updateError);
        }
    }

    // 4b. If protein test, update biometrics (gender, age, weight, height)
    if (testType === 'protein' && rawData) {
        try {
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    ...(rawData.gender ? { gender: rawData.gender } : {}),
                    ...(rawData.age ? { age: Number(rawData.age) } : {}),
                    ...(rawData.weight ? { weight: Number(rawData.weight) } : {}),
                    ...(rawData.height ? { height: Number(rawData.height) } : {})
                }
            });
        } catch (updateError) {
            console.error('Failed to update user profile with protein results:', updateError);
        }
    }

    // 5. Revalidate the cabinet page so the new result shows up
    revalidatePath('/[locale]/cabinet', 'page')
    revalidatePath('/[locale]/cabinet/results', 'page')

    return { success: true }
}

export async function getUserBiometrics() {
    try {
        const supabase = await createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return null;
        const u = await prisma.user.findUnique({
            where: { id: user.id },
            select: { gender: true, age: true, weight: true, height: true }
        });
        return u;
    } catch (e) {
        return null;
    }
}
