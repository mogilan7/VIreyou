import React from 'react';
import { redirect } from 'next/navigation';
import Sidebar from "@/components/dashboard/Sidebar";
import DashboardViews from "@/components/dashboard/aeterna/DashboardViews";
import { createClient } from '@/utils/supabase/server';
import prisma from '@/lib/prisma';
import { createOneTimeTelegramLinkUrl } from '@/lib/auth/telegramLinkToken';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export default async function ClientDashboardPage({ params }: { params: Promise<{ locale: string }> }) {
    const { locale } = await params;
    const isRu = locale !== 'en';

    try {
        const supabase = await createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();

        if (authError || !user) {
            redirect(`/${locale}/login`);
        }

        const userId = user.id;

        // 1. Fetch authenticated user's profile & test results strictly scoped to user.id
        const [{ data: sbProfile, error: profileErr }, { data: sbResults, error: resultsErr }] = await Promise.all([
            supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
            supabase.from('test_results').select('*').eq('user_id', userId).order('created_at', { ascending: false })
        ]);

        if (profileErr) console.warn('[cabinet] Profile fetch warning:', profileErr.message);
        if (resultsErr) console.warn('[cabinet] Results fetch warning:', resultsErr.message);

        // 2. Fetch real Prisma relations using exact schema.prisma PascalCase names (UX-003.6)
        let dbUser = null;
        let dbLoadError = false;
        try {
            dbUser = await prisma.user.findUnique({
                where: { id: userId },
                include: {
                    HealthData: true,
                    BiomarkerResult: {
                        orderBy: { recorded_at: 'desc' }
                    },
                    AccessPermission: {
                        include: {
                            Test: true
                        }
                    },
                    NutritionLog: { orderBy: { created_at: 'desc' }, take: 30 },
                    SleepLog: { orderBy: { created_at: 'desc' }, take: 30 },
                    ActivityLog: { orderBy: { created_at: 'desc' }, take: 30 },
                    HabitLog: { orderBy: { created_at: 'desc' }, take: 30 },
                    HydrationLog: { orderBy: { created_at: 'desc' }, take: 30 }
                }
            });
        } catch (prismaErr) {
            console.error('[cabinet] Prisma fetch error:', prismaErr);
            dbLoadError = true;
        }

        // Never silently show fabricated demo metrics when DB fails for an authenticated user
        if (dbLoadError && !sbResults) {
            return (
                <div className="min-h-screen font-sans flex transition-colors duration-300">
                    <Sidebar role="client" profileName={sbProfile?.full_name || user.user_metadata?.full_name || (isRu ? 'Пользователь' : 'User')} />
                    <main className="flex-1 w-full lg:ml-64 p-6 md:p-10 pt-24 lg:pt-10 flex items-center justify-center">
                        <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-sm border border-red-200 text-center space-y-4">
                            <h1 className="text-xl font-bold text-red-700">
                                {isRu ? 'Не удалось загрузить данные кабинета' : 'Unable to Load Cabinet Data'}
                            </h1>
                            <p className="text-sm text-slate-600">
                                {isRu
                                    ? 'Временная ошибка подключения к базе данных. Ваши данные в безопасности — попробуйте обновить страницу.'
                                    : 'Temporary database connection error. Your data is safe — please refresh the page.'}
                            </p>
                            <a
                                href={`/${locale}/cabinet`}
                                className="inline-block w-full bg-[#1B3B2B] text-white py-3 rounded-xl font-semibold text-sm hover:bg-[#132B1F]"
                            >
                                {isRu ? 'Обновить страницу' : 'Reload Page'}
                            </a>
                        </div>
                    </main>
                </div>
            );
        }

        const resolvedName =
            sbProfile?.full_name ||
            user.user_metadata?.full_name ||
            dbUser?.full_name ||
            (isRu ? 'Пользователь' : 'User');

        const profile = {
            full_name: resolvedName,
            id: userId,
            email: user.email
        };

        // Real HealthData only (null/empty state when user has no HealthData row yet — NEVER demo numbers!)
        const healthData = dbUser?.HealthData
            ? { ...dbUser.HealthData }
            : {
                longevity_score: null,
                biological_age_actual: null,
                biological_age_calc: null,
                glucose: null,
                ferritin: null,
                cortisol: null,
                vitamin_d3: null,
                insulin: null,
                ldl_cholesterol: null,
                crp: null,
                homocysteine: null,
                vo2_max: null,
                nutrient_density_pct: null,
                fasting_window: null
            };

        const latestBioAgeResult = sbResults?.find((r) => r.test_type === 'bio-age' || r.test_type === 'systemic-bio-age');
        if (latestBioAgeResult && latestBioAgeResult.score !== null && latestBioAgeResult.score !== undefined) {
            (healthData as any).biological_age_calc = Number(latestBioAgeResult.score);
        }

        const biomarkerResults = dbUser?.BiomarkerResult || [];

        // Real test results only (empty array when user has not completed tests yet — NEVER demo scores!)
        const testResults: any[] = (sbResults || []).map((r) => ({
            id: r.id,
            test_type: r.test_type,
            score: r.score,
            interpretation: r.interpretation,
            rawData: r.raw_data || r.rawData,
            created_at: r.created_at
        }));

        // Append specialist-granted tests without fabricating demo scores
        if (dbUser?.AccessPermission && dbUser.AccessPermission.length > 0) {
            for (const ap of dbUser.AccessPermission) {
                if (!testResults.find((tr) => tr.test_type === ap.test_id)) {
                    testResults.push({
                        test_type: ap.test_id,
                        score: null,
                        interpretation: ap.Test?.description || (isRu ? 'Доступ открыт специалистом — тест ещё не пройден' : 'Granted by specialist — not completed yet')
                    });
                }
            }
        }

        let telegramLinkUrl: string | null = null;
        if (dbUser && !dbUser.telegram_id) {
            try {
                telegramLinkUrl = await createOneTimeTelegramLinkUrl(dbUser.id);
            } catch (linkErr) {
                console.error('[cabinet] Failed to generate one-time Telegram link URL:', linkErr);
            }
        }

        return (
            <div className="min-h-screen font-sans flex transition-colors duration-300">
                <Sidebar role="client" profileName={profile.full_name} />

                <main className="flex-1 w-full lg:ml-64 p-4 md:p-8 overflow-x-hidden pt-24 lg:pt-8">
                    {dbLoadError && (
                        <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                            {isRu
                                ? 'Часть расширенных показателей временно не загрузилась. Отображаются доступные реальные записи.'
                                : 'Some extended metrics failed to load temporarily. Showing available real records.'}
                        </div>
                    )}

                    {dbUser && !dbUser.telegram_id && telegramLinkUrl && (
                        <div className="mb-6 bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between shadow-sm">
                            <div className="flex items-center mb-4 sm:mb-0">
                                <div className="bg-blue-100 p-2 rounded-full mr-4 text-blue-600">
                                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                                        <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.896-.667 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
                                    </svg>
                                </div>
                                <div>
                                    <h3 className="text-sm font-bold text-gray-800">{isRu ? 'Подключите Telegram' : 'Connect Telegram'}</h3>
                                    <p className="text-xs text-gray-600">{isRu ? 'Получайте уведомления и ведите дневник образа жизни в мессенджере.' : 'Receive notifications and track your lifestyle diary in Telegram.'}</p>
                                </div>
                            </div>
                            <a
                                href={telegramLinkUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="whitespace-nowrap px-4 py-2 bg-[#0088cc] hover:bg-[#0077b5] text-white text-sm font-semibold rounded-lg transition-colors"
                            >
                                {isRu ? 'Подключить Telegram' : 'Connect Telegram'}
                            </a>
                        </div>
                    )}

                    <DashboardViews
                        profile={profile}
                        testResults={testResults}
                        healthData={healthData}
                        biomarkerResults={biomarkerResults}
                        nutritionLogs={dbUser?.NutritionLog || []}
                        sleepLogs={dbUser?.SleepLog || []}
                        activityLogs={dbUser?.ActivityLog || []}
                        habitLogs={dbUser?.HabitLog || []}
                        hydrationLogs={dbUser?.HydrationLog || []}
                        user={dbUser}
                    />
                </main>
            </div>
        );
    } catch (err: any) {
        // Re-throw Next.js redirect errors cleanly
        if (err?.digest?.startsWith?.('NEXT_REDIRECT')) throw err;
        console.error('[cabinet] Fatal Dashboard Error:', err);
        return (
            <div className="min-h-screen flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-white p-8 rounded-2xl shadow-lg border border-red-100 text-center space-y-4">
                    <h1 className="text-2xl font-bold text-red-600">
                        {isRu ? 'Ошибка загрузки кабинета' : 'Cabinet Load Error'}
                    </h1>
                    <p className="text-sm text-gray-600">
                        {isRu
                            ? 'Произошла временная ошибка при загрузке данных. Пожалуйста, обновите страницу.'
                            : 'A temporary error occurred while loading your data. Please reload the page.'}
                    </p>
                    <a
                        href={`/${locale}/cabinet`}
                        className="inline-block w-full bg-[#1B3B2B] text-white py-3 rounded-xl font-semibold text-sm hover:bg-[#132B1F]"
                    >
                        {isRu ? 'Попробовать снова' : 'Try Again'}
                    </a>
                </div>
            </div>
        );
    }
}
