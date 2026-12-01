import * as dotenv from "dotenv";
import * as path from "path";
dotenv.config({ path: path.resolve(__dirname, "../.env.local") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });
/**
 * Еженедельная автоматическая выгрузка воронки VIReyou
 * Выгружает данные из Supabase (view public.weekly_funnel и AnalyticsEvent)
 * за последние 7 дней и предыдущие 7 дней.
 * 
 * Сохраняет CSV с UTF-8 BOM в папку Google Drive:
 * ~/Library/CloudStorage/GoogleDrive-mogilev.andrey@gmail.com/Мой диск/VIReyou/VIReyou_Аналитика/
 * а также в локальный backup scripts/exports/
 */

import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import { HISTORICAL_TEST_SOURCES, INTERNAL_USER_IDS } from '../src/config/internal-traffic';

const prisma = new PrismaClient();

function getFormattedDate(): string {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatDate(d: Date | string): string {
    const date = new Date(d);
    return date.toISOString().split('T')[0];
}

function calcChange(last: number, prev: number): string {
    if (prev === 0) {
        return last > 0 ? '+100%' : '0%';
    }
    const diff = ((last - prev) / prev) * 100;
    const sign = diff > 0 ? '+' : '';
    return `${sign}${diff.toFixed(1)}%`;
}

function calcPct(part: number, total: number): string {
    if (!total || total === 0) return '0.0%';
    return `${((part / total) * 100).toFixed(1)}%`;
}

interface FunnelRow {
    period: string;
    period_start: string;
    period_end: string;
    portal_visits: number;
    portal_visits_total?: number;
    portal_visits_utm: number;
    portal_visits_utm_total?: number;
    bot_reg_total: number;
    bot_reg_total_all?: number;
    bot_reg_with_referrer: number;
    bot_reg_with_start_param: number;
    bot_reg_organic: number;
    bot_start_total: number;
    bot_start_total_all?: number;
    bot_start_yt: number;
    event_bot_signups: number;
    tests_completed_total: number;
    tests_completed_total_all?: number;
    tests_unique_users: number;
    tests_unique_users_in_bot: number;
    event_tests_started: number;
    event_tests_started_total?: number;
    event_tests_completed_all: number;
    event_tests_completed_all_total?: number;
    event_tests_completed_anon: number;
    test_systemic_bio_age: number;
    test_systemic_bio_age_in_bot: number;
    test_functional_reserve: number;
    test_functional_reserve_in_bot: number;
    test_energy: number;
    test_energy_in_bot: number;
    test_circadian: number;
    test_circadian_in_bot: number;
    test_insomnia: number;
    test_insomnia_in_bot: number;
    test_sarc_f: number;
    test_sarc_f_in_bot: number;
    event_start_systemic_bio_age: number;
    event_start_functional_reserve: number;
    event_start_energy: number;
    event_start_circadian: number;
    event_start_insomnia: number;
    event_start_sarc_f: number;
    test_protein?: number;
    event_start_protein?: number;
    activated_users_24h: number;
    event_first_meals_logged: number;
    d7_cohort_size: number;
    d7_active_users: number;
    event_paywall_views: number;
    event_paywall_views_total?: number;
    event_paywall_portal: number;
    event_paywall_bot: number;
    event_checkout_clicks: number;
    event_checkout_clicks_total?: number;
    checkout_clicks_pending: number;
    checkout_clicks_pending_total?: number;
    successful_payments_count: number;
    successful_payments_count_total?: number;
    successful_payments_sum: string | number;
    successful_payments_sum_total?: string | number;
    // DEV-001: UTC period boundaries & Instagram attribution metrics
    period_start_ts?: Date | string;
    period_end_ts?: Date | string;
    ig_portal_visits?: number;
    ig_portal_unique_visitors?: number;
    ig_portal_test_starts?: number;
    ig_portal_test_completes?: number;
    ig_portal_signups?: number;
    ig_portal_bot_clicks?: number;
    ig_portal_paywall_views?: number;
    ig_portal_checkout_clicks?: number;
    ig_bot_starts?: number;
    ig_bot_new_users?: number;
    ig_bot_repeat_starts?: number;
    ig_bot_first_meal?: number;
    ig_bot_paywall_views?: number;
    ig_bot_checkout_clicks?: number;
}

interface CampaignRow {
    campaign: string;
    source: string;
    medium: string;
    visits: number;
    test_starts: number;
    test_completes: number;
    bot_starts: number;
    bot_signups: number;
    checkout_clicks: number;
}

interface ChannelBreakdownRow {
    utm_source: string;
    utm_medium: string;
    utm_campaign: string;
    destination: string;
    entries_count: number;
    unique_actors: number;
    test_starts: number;
    test_completes: number;
    signups: number;
    repeat_bot_starts: number;
    bot_clicks: number;
    first_meals: number;
    paywall_views: number;
    checkout_clicks: number;
}

interface TrafficClassRow {
    utm_source: string;
    traffic_class: string;
    visits: number;
    unique_sessions: number;
    in_app_browser_visits: number;
}

export interface ExportWeeklyOptions {
    testOutputPath?: string;
}

async function exportWeeklyMetrics(options: ExportWeeklyOptions = {}) {
    console.log('[METRICS EXPORT] Starting weekly funnel export...');

    // 1. Query view weekly_funnel
    const rows = await prisma.$queryRaw<FunnelRow[]>`
        SELECT * FROM public.weekly_funnel;
    `;

    if (!rows || rows.length < 2) {
        throw new Error(`Expected 2 rows from weekly_funnel view, got ${rows?.length || 0}`);
    }

    const last = rows.find(r => r.period === 'last_7_days') || rows[0];
    const prev = rows.find(r => r.period === 'previous_7_days') || rows[1];

    const lastStartTs = last.period_start_ts ? new Date(last.period_start_ts) : new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const lastEndTs = last.period_end_ts ? new Date(last.period_end_ts) : new Date();
    const prevStartTs = prev.period_start_ts ? new Date(prev.period_start_ts) : new Date(Date.now() - 14 * 24 * 3600 * 1000);
    const prevEndTs = prev.period_end_ts ? new Date(prev.period_end_ts) : lastStartTs;

    const lastRange = `${formatDate(last.period_start)} — ${formatDate(last.period_end)} UTC`;
    const prevRange = `${formatDate(prev.period_start)} — ${formatDate(prev.period_end)} UTC`;

    console.log(`[METRICS EXPORT] Loaded periods (UTC half-open [start, end)): Last (${lastStartTs.toISOString()} .. ${lastEndTs.toISOString()}) vs Prev (${prevStartTs.toISOString()} .. ${prevEndTs.toISOString()})`);

    // 2. Query Top-5 campaigns from AnalyticsEvent (strictly excluding internal & test traffic, exact UTC boundaries)
    let topCampaigns: CampaignRow[] = [];
    try {
        topCampaigns = await prisma.$queryRaw<CampaignRow[]>`
            WITH internal_ids AS (
                SELECT id::text AS id FROM "User"
                WHERE role = 'admin'
                   OR email LIKE 'dev001_test_%'
                   OR utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                   OR start_param = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                UNION
                SELECT unnest(${INTERNAL_USER_IDS}::text[])
            ),
            internal_sessions AS (
                SELECT DISTINCT session_id FROM "AnalyticsEvent"
                WHERE session_id IS NOT NULL
                  AND (
                    meta->>'is_internal' = 'true'
                    OR meta->>'is_test' = 'true'
                    OR meta->>'payload_kind' = 'internal_test'
                    OR utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                    OR meta->>'payload' = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                    OR session_id LIKE 'test_%'
                    OR user_id IN (SELECT id FROM internal_ids)
                  )
            ),
            clean_events AS (
                SELECT ae.*
                FROM "AnalyticsEvent" ae
                WHERE ae.created_at >= ${lastStartTs} AND ae.created_at < ${lastEndTs}
                  AND ae.meta->>'is_internal' IS DISTINCT FROM 'true'
                  AND ae.meta->>'is_test' IS DISTINCT FROM 'true'
                  AND ae.meta->>'payload_kind' IS DISTINCT FROM 'internal_test'
                  AND (ae.utm_source IS NULL OR NOT (ae.utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])))
                  AND (ae.meta->>'payload' IS NULL OR NOT ((ae.meta->>'payload') = ANY(${HISTORICAL_TEST_SOURCES}::text[])))
                  AND (ae.session_id IS NULL OR ae.session_id NOT LIKE 'test_%')
                  AND (ae.user_id IS NULL OR ae.user_id NOT IN (SELECT id FROM internal_ids))
                  AND (ae.session_id IS NULL OR NOT EXISTS (SELECT 1 FROM internal_sessions s WHERE s.session_id = ae.session_id))
            )
            SELECT
                COALESCE(NULLIF(utm_campaign, ''), '(не указана)') AS campaign,
                COALESCE(NULLIF(utm_source, ''), '(не указан)') AS source,
                COALESCE(NULLIF(utm_medium, ''), '(не указан)') AS medium,
                count(*) FILTER (WHERE event = 'portal_visit')::int AS visits,
                count(*) FILTER (WHERE event = 'test_start')::int AS test_starts,
                count(*) FILTER (WHERE event = 'test_complete')::int AS test_completes,
                count(*) FILTER (WHERE event = 'bot_start')::int AS bot_starts,
                count(*) FILTER (WHERE event = 'bot_signup')::int AS bot_signups,
                count(*) FILTER (WHERE event = 'checkout_click')::int AS checkout_clicks
            FROM clean_events
            GROUP BY utm_campaign, utm_source, utm_medium
            ORDER BY (count(*) FILTER (WHERE event = 'portal_visit') + count(*) FILTER (WHERE event = 'bot_start')) DESC, test_starts DESC
            LIMIT 5;
        `;
    } catch (e) {
        console.warn('[METRICS EXPORT] Warning: Failed to query top campaigns:', e);
    }

    // 2a. Query full channel breakdown by source / medium / campaign / destination (clean traffic only)
    let channelBreakdown: ChannelBreakdownRow[] = [];
    try {
        channelBreakdown = await prisma.$queryRaw<ChannelBreakdownRow[]>`
            WITH internal_ids AS (
                SELECT id::text AS id FROM "User"
                WHERE role = 'admin'
                   OR email LIKE 'dev001_test_%'
                   OR utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                   OR start_param = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                UNION
                SELECT unnest(${INTERNAL_USER_IDS}::text[])
            ),
            internal_sessions AS (
                SELECT DISTINCT session_id FROM "AnalyticsEvent"
                WHERE session_id IS NOT NULL
                  AND (
                    meta->>'is_internal' = 'true'
                    OR meta->>'is_test' = 'true'
                    OR meta->>'payload_kind' = 'internal_test'
                    OR utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                    OR meta->>'payload' = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                    OR session_id LIKE 'test_%'
                    OR user_id IN (SELECT id FROM internal_ids)
                  )
            ),
            clean_events AS (
                SELECT ae.*
                FROM "AnalyticsEvent" ae
                WHERE ae.created_at >= ${lastStartTs} AND ae.created_at < ${lastEndTs}
                  AND ae.meta->>'is_internal' IS DISTINCT FROM 'true'
                  AND ae.meta->>'is_test' IS DISTINCT FROM 'true'
                  AND ae.meta->>'payload_kind' IS DISTINCT FROM 'internal_test'
                  AND (ae.utm_source IS NULL OR NOT (ae.utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])))
                  AND (ae.meta->>'payload' IS NULL OR NOT ((ae.meta->>'payload') = ANY(${HISTORICAL_TEST_SOURCES}::text[])))
                  AND (ae.session_id IS NULL OR ae.session_id NOT LIKE 'test_%')
                  AND (ae.user_id IS NULL OR ae.user_id NOT IN (SELECT id FROM internal_ids))
                  AND (ae.session_id IS NULL OR NOT EXISTS (SELECT 1 FROM internal_sessions s WHERE s.session_id = ae.session_id))
            )
            SELECT
                COALESCE(NULLIF(utm_source, ''), '(direct/none)') AS utm_source,
                COALESCE(NULLIF(utm_medium, ''), '(none)') AS utm_medium,
                COALESCE(NULLIF(utm_campaign, ''), '(none)') AS utm_campaign,
                COALESCE(NULLIF(source, ''), 'unknown') AS destination,
                count(*) FILTER (WHERE event IN ('portal_visit', 'bot_start'))::int AS entries_count,
                count(DISTINCT COALESCE(user_id, session_id)) FILTER (WHERE event IN ('portal_visit', 'bot_start'))::int AS unique_actors,
                count(*) FILTER (WHERE event = 'test_start')::int AS test_starts,
                count(*) FILTER (WHERE event = 'test_complete')::int AS test_completes,
                count(*) FILTER (WHERE event IN ('portal_signup', 'bot_signup'))::int AS signups,
                count(*) FILTER (WHERE event = 'bot_start' AND meta->>'is_returning_user' = 'true')::int AS repeat_bot_starts,
                count(*) FILTER (WHERE event = 'bot_click')::int AS bot_clicks,
                count(*) FILTER (WHERE event = 'first_meal_logged')::int AS first_meals,
                count(*) FILTER (WHERE event = 'paywall_view')::int AS paywall_views,
                count(*) FILTER (WHERE event = 'checkout_click')::int AS checkout_clicks
            FROM clean_events
            GROUP BY utm_source, utm_medium, utm_campaign, source
            ORDER BY
                CASE WHEN utm_source = 'instagram' AND utm_medium = 'bio' AND utm_campaign = 'profile' THEN 0 ELSE 1 END,
                entries_count DESC,
                test_starts DESC;
        `;
    } catch (e) {
        console.warn('[METRICS EXPORT] Warning: Failed to query channel breakdown:', e);
    }

    // 2a-bis. Non-destructive traffic_class breakdown for portal_visit (DEV-001 p. 6: human / suspected_bot / confirmed_bot / unclassified)
    let trafficClassBreakdown: TrafficClassRow[] = [];
    try {
        trafficClassBreakdown = await prisma.$queryRaw<TrafficClassRow[]>`
            WITH internal_ids AS (
                SELECT id::text AS id FROM "User"
                WHERE role = 'admin'
                   OR email LIKE 'dev001_test_%'
                   OR utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                   OR start_param = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                UNION
                SELECT unnest(${INTERNAL_USER_IDS}::text[])
            ),
            internal_sessions AS (
                SELECT DISTINCT session_id FROM "AnalyticsEvent"
                WHERE session_id IS NOT NULL
                  AND (
                    meta->>'is_internal' = 'true'
                    OR meta->>'is_test' = 'true'
                    OR meta->>'payload_kind' = 'internal_test'
                    OR utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                    OR meta->>'payload' = ANY(${HISTORICAL_TEST_SOURCES}::text[])
                    OR session_id LIKE 'test_%'
                    OR user_id IN (SELECT id FROM internal_ids)
                  )
            ),
            clean_visits AS (
                SELECT ae.*
                FROM "AnalyticsEvent" ae
                WHERE ae.event = 'portal_visit'
                  AND ae.created_at >= ${lastStartTs} AND ae.created_at < ${lastEndTs}
                  AND ae.meta->>'is_internal' IS DISTINCT FROM 'true'
                  AND ae.meta->>'is_test' IS DISTINCT FROM 'true'
                  AND ae.meta->>'payload_kind' IS DISTINCT FROM 'internal_test'
                  AND (ae.utm_source IS NULL OR NOT (ae.utm_source = ANY(${HISTORICAL_TEST_SOURCES}::text[])))
                  AND (ae.meta->>'payload' IS NULL OR NOT ((ae.meta->>'payload') = ANY(${HISTORICAL_TEST_SOURCES}::text[])))
                  AND (ae.session_id IS NULL OR ae.session_id NOT LIKE 'test_%')
                  AND (ae.user_id IS NULL OR ae.user_id NOT IN (SELECT id FROM internal_ids))
                  AND (ae.session_id IS NULL OR NOT EXISTS (SELECT 1 FROM internal_sessions s WHERE s.session_id = ae.session_id))
            )
            SELECT
                COALESCE(NULLIF(utm_source, ''), '(direct/none)') AS utm_source,
                COALESCE(NULLIF(meta->>'traffic_class', ''), 'unclassified') AS traffic_class,
                count(*)::int AS visits,
                count(DISTINCT COALESCE(user_id, session_id))::int AS unique_sessions,
                count(*) FILTER (WHERE (meta->>'is_in_app_browser') = 'true')::int AS in_app_browser_visits
            FROM clean_visits
            GROUP BY utm_source, COALESCE(NULLIF(meta->>'traffic_class', ''), 'unclassified')
            ORDER BY
                CASE WHEN utm_source = 'instagram' THEN 0 ELSE 1 END,
                visits DESC;
        `;
    } catch (e) {
        console.warn('[METRICS EXPORT] Warning: Failed to query traffic_class breakdown:', e);
    }

    // Гарантируем присутствие строк Instagram bio / profile (portal и telegram_bot) независимо от попадания в ТОП-5
    const mandatoryInstagramRows: Array<{ destination: string }> = [
        { destination: 'portal' },
        { destination: 'telegram_bot' },
    ];
    for (const reqRow of mandatoryInstagramRows) {
        const exists = channelBreakdown.some(
            r => r.utm_source === 'instagram' && r.utm_medium === 'bio' && r.utm_campaign === 'profile' && r.destination === reqRow.destination
        );
        if (!exists) {
            channelBreakdown.unshift({
                utm_source: 'instagram',
                utm_medium: 'bio',
                utm_campaign: 'profile',
                destination: reqRow.destination,
                entries_count: 0,
                unique_actors: 0,
                test_starts: 0,
                test_completes: 0,
                signups: 0,
                repeat_bot_starts: 0,
                bot_clicks: 0,
                first_meals: 0,
                paywall_views: 0,
                checkout_clicks: 0,
            });
        }
    }

    // 2b. Query protein metrics (fallback if weekly_funnel view not migrated yet)
    let proteinLastStarts = Number((last as any).event_start_protein || 0);
    let proteinLastSaves = Number((last as any).test_protein || 0);
    let proteinPrevStarts = Number((prev as any).event_start_protein || 0);
    let proteinPrevSaves = Number((prev as any).test_protein || 0);

    if (!("test_protein" in last)) {
        try {
            const [ls, lsv, ps, psv] = await Promise.all([
                prisma.analyticsEvent.count({
                    where: {
                        event: "test_start",
                        meta: { path: ["testType"], equals: "protein" },
                        created_at: { gte: new Date(last.period_start), lt: new Date(last.period_end) }
                    }
                }),
                prisma.test_results.count({
                    where: {
                        test_type: "protein",
                        created_at: { gte: new Date(last.period_start), lt: new Date(last.period_end) }
                    }
                }),
                prisma.analyticsEvent.count({
                    where: {
                        event: "test_start",
                        meta: { path: ["testType"], equals: "protein" },
                        created_at: { gte: new Date(prev.period_start), lt: new Date(prev.period_end) }
                    }
                }),
                prisma.test_results.count({
                    where: {
                        test_type: "protein",
                        created_at: { gte: new Date(prev.period_start), lt: new Date(prev.period_end) }
                    }
                })
            ]);
            proteinLastStarts = ls;
            proteinLastSaves = lsv;
            proteinPrevStarts = ps;
            proteinPrevSaves = psv;
        } catch (e) {
            console.warn("[METRICS EXPORT] Warning: Failed to query fallback protein counts:", e);
        }
    }

    // 3. Assemble main funnel metrics
    const funnelMetrics = [
        // 0. Трафик и Визиты
        {
            category: '0. Трафик и Визиты портала',
            metric: 'Визиты портала (сессии portal_visit)',
            last: Number(last.portal_visits || 0),
            prev: Number(prev.portal_visits || 0),
            change: calcChange(Number(last.portal_visits || 0), Number(prev.portal_visits || 0)),
            status: 'Активно',
            note: 'Первый заход в уникальной сессии (без внутренней команды)'
        },
        {
            category: '0. Трафик и Визиты портала',
            metric: 'Визиты портала (всего)',
            last: Number(last.portal_visits_total ?? last.portal_visits ?? 0),
            prev: Number(prev.portal_visits_total ?? prev.portal_visits ?? 0),
            change: calcChange(Number(last.portal_visits_total ?? last.portal_visits ?? 0), Number(prev.portal_visits_total ?? prev.portal_visits ?? 0)),
            status: 'Активно',
            note: 'Все сессии portal_visit (включая команду)'
        },
        {
            category: '0. Трафик и Визиты портала',
            metric: 'Визиты с UTM-метками (маркетинговый трафик)',
            last: Number(last.portal_visits_utm || 0),
            prev: Number(prev.portal_visits_utm || 0),
            change: calcChange(Number(last.portal_visits_utm || 0), Number(prev.portal_visits_utm || 0)),
            status: 'Активно',
            note: 'Визиты с известным utm_source (YouTube, Reels и т.д.)'
        },
        {
            category: '0. Трафик и Визиты портала',
            metric: 'Доля размеченного UTM-трафика (%)',
            last: calcPct(Number(last.portal_visits_utm || 0), Number(last.portal_visits || 0)),
            prev: calcPct(Number(prev.portal_visits_utm || 0), Number(prev.portal_visits || 0)),
            change: '-',
            status: 'Активно',
            note: 'portal_visits_utm / portal_visits'
        },

        // 1. Привлечение и бот
        {
            category: '1. Привлечение и Бот',
            metric: 'Запуски бота (события bot_start)',
            last: Number(last.bot_start_total || 0),
            prev: Number(prev.bot_start_total || 0),
            change: calcChange(Number(last.bot_start_total || 0), Number(prev.bot_start_total || 0)),
            status: 'Активно',
            note: 'События /start бота в Telegram (без команды)'
        },
        {
            category: '1. Привлечение и Бот',
            metric: 'Запуски бота (всего)',
            last: Number(last.bot_start_total_all ?? last.bot_start_total ?? 0),
            prev: Number(prev.bot_start_total_all ?? prev.bot_start_total ?? 0),
            change: calcChange(Number(last.bot_start_total_all ?? last.bot_start_total ?? 0), Number(prev.bot_start_total_all ?? prev.bot_start_total ?? 0)),
            status: 'Активно',
            note: 'Все события /start бота в Telegram'
        },
        {
            category: '1. Привлечение и Бот',
            metric: 'Запуски бота из YouTube (start=yt_*)',
            last: Number(last.bot_start_yt || 0),
            prev: Number(prev.bot_start_yt || 0),
            change: calcChange(Number(last.bot_start_yt || 0), Number(prev.bot_start_yt || 0)),
            status: 'Активно',
            note: 'Переходы по ссылкам t.me/vireyou_bot?start=yt_<тема>'
        },
{
            category: '1. Привлечение и Бот',
            metric: 'Создано профилей в боте (события bot_signup)',
            last: Number(last.event_bot_signups || 0),
            prev: Number(prev.event_bot_signups || 0),
            change: calcChange(Number(last.event_bot_signups || 0), Number(prev.event_bot_signups || 0)),
            status: 'Активно',
            note: 'Момент создания Telegram-first профиля при /start'
        },
        {
            category: '1. Привлечение и Бот',
            metric: 'Новые регистрации в боте (всего)',
            last: Number(last.bot_reg_total),
            prev: Number(prev.bot_reg_total),
            change: calcChange(Number(last.bot_reg_total), Number(prev.bot_reg_total)),
            status: 'Активно',
            note: 'Пользователи с telegram_id, созданные за период'
        },
        {
            category: '1. Привлечение и Бот',
            metric: 'Регистрации с меткой start_param',
            last: Number(last.bot_reg_with_start_param || 0),
            prev: Number(prev.bot_reg_with_start_param || 0),
            change: calcChange(Number(last.bot_reg_with_start_param || 0), Number(prev.bot_reg_with_start_param || 0)),
            status: 'Активно',
            note: 'Регистрации с сохраненным start_param (YouTube, кампании)'
        },
        {
            category: '1. Привлечение и Бот',
            metric: 'Регистрации по реферальной ссылке',
            last: Number(last.bot_reg_with_referrer),
            prev: Number(prev.bot_reg_with_referrer),
            change: calcChange(Number(last.bot_reg_with_referrer), Number(prev.bot_reg_with_referrer)),
            status: 'Активно',
            note: 'Пользователи с заполненным referrer_id'
        },
        {
            category: '1. Привлечение и Бот',
            metric: 'Органические регистрации в боте',
            last: Number(last.bot_reg_organic),
            prev: Number(prev.bot_reg_organic),
            change: calcChange(Number(last.bot_reg_organic), Number(prev.bot_reg_organic)),
            status: 'Активно',
            note: 'Без реферера и без рекламного start_param'
        },

        // 2. Диагностика и Тесты (Общие)
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Начатые тесты на портале (test_start)',
            last: Number(last.event_tests_started || 0),
            prev: Number(prev.event_tests_started || 0),
            change: calcChange(Number(last.event_tests_started || 0), Number(prev.event_tests_started || 0)),
            status: 'Активно',
            note: 'События test_start из AnalyticsEvent (без команды)'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Начатые тесты на портале (всего)',
            last: Number(last.event_tests_started_total ?? last.event_tests_started ?? 0),
            prev: Number(prev.event_tests_started_total ?? prev.event_tests_started ?? 0),
            change: calcChange(Number(last.event_tests_started_total ?? last.event_tests_started ?? 0), Number(prev.event_tests_started_total ?? prev.event_tests_started ?? 0)),
            status: 'Активно',
            note: 'Все события test_start из AnalyticsEvent'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Завершенные тесты (test_complete)',
            last: Number(last.event_tests_completed_all || 0),
            prev: Number(prev.event_tests_completed_all || 0),
            change: calcChange(Number(last.event_tests_completed_all || 0), Number(prev.event_tests_completed_all || 0)),
            status: 'Активно',
            note: 'События test_complete из AnalyticsEvent (без команды)'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Завершенные тесты (всего)',
            last: Number(last.event_tests_completed_all_total ?? last.event_tests_completed_all ?? 0),
            prev: Number(prev.event_tests_completed_all_total ?? prev.event_tests_completed_all ?? 0),
            change: calcChange(Number(last.event_tests_completed_all_total ?? last.event_tests_completed_all ?? 0), Number(prev.event_tests_completed_all_total ?? prev.event_tests_completed_all ?? 0)),
            status: 'Активно',
            note: 'Все события test_complete из AnalyticsEvent'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Завершено тестов анонимами (без входа)',
            last: Number(last.event_tests_completed_anon || 0),
            prev: Number(prev.event_tests_completed_anon || 0),
            change: calcChange(Number(last.event_tests_completed_anon || 0), Number(prev.event_tests_completed_anon || 0)),
            status: 'Активно',
            note: 'Пользователи, прошедшие тест до регистрации/входа'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Конверсия прохождения тестов (Complete / Start %)',
            last: calcPct(Number(last.event_tests_completed_all || 0), Number(last.event_tests_started || 0)),
            prev: calcPct(Number(prev.event_tests_completed_all || 0), Number(prev.event_tests_started || 0)),
            change: '-',
            status: 'Активно',
            note: 'event_tests_completed_all / event_tests_started'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Сохраненные тесты в профилях (test_results)',
            last: Number(last.tests_completed_total),
            prev: Number(prev.tests_completed_total),
            change: calcChange(Number(last.tests_completed_total), Number(prev.tests_completed_total)),
            status: 'Активно',
            note: 'Записи в таблице test_results авторизованных пользователей'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Уникальные пользователи, сохранившие тесты',
            last: Number(last.tests_unique_users),
            prev: Number(prev.tests_unique_users),
            change: calcChange(Number(last.tests_unique_users), Number(prev.tests_unique_users)),
            status: 'Активно',
            note: 'Количество человек, сохранивших результат хотя бы 1 теста'
        },
        {
            category: '2. Диагностика и Тесты (Общие)',
            metric: 'Из них зарегистрированы в боте (чел)',
            last: Number(last.tests_unique_users_in_bot),
            prev: Number(prev.tests_unique_users_in_bot),
            change: calcChange(Number(last.tests_unique_users_in_bot), Number(prev.tests_unique_users_in_bot)),
            status: 'Активно',
            note: 'Прошли тест и имеют привязанный telegram_id'
        },

        // 2.1. Детализация тестов
        {
            category: '2.1. Детализация тестов',
            metric: 'Биовозраст систем (systemic-bio-age) [старт / сохр]',
            last: `${last.event_start_systemic_bio_age || 0} / ${last.test_systemic_bio_age}`,
            prev: `${prev.event_start_systemic_bio_age || 0} / ${prev.test_systemic_bio_age}`,
            change: calcChange(Number(last.test_systemic_bio_age), Number(prev.test_systemic_bio_age)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },
        {
            category: '2.1. Детализация тестов',
            metric: 'Функциональный резерв (functional-reserve) [старт / сохр]',
            last: `${last.event_start_functional_reserve || 0} / ${last.test_functional_reserve}`,
            prev: `${prev.event_start_functional_reserve || 0} / ${prev.test_functional_reserve}`,
            change: calcChange(Number(last.test_functional_reserve), Number(prev.test_functional_reserve)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },
        {
            category: '2.1. Детализация тестов',
            metric: 'Энергообмен BMR/TDEE (energy) [старт / сохр]',
            last: `${last.event_start_energy || 0} / ${last.test_energy}`,
            prev: `${prev.event_start_energy || 0} / ${prev.test_energy}`,
            change: calcChange(Number(last.test_energy), Number(prev.test_energy)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },
        {
            category: '2.1. Детализация тестов',
            metric: 'Циркадный хронотип (circadian) [старт / сохр]',
            last: `${last.event_start_circadian || 0} / ${last.test_circadian}`,
            prev: `${prev.event_start_circadian || 0} / ${prev.test_circadian}`,
            change: calcChange(Number(last.test_circadian), Number(prev.test_circadian)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },
        {
            category: '2.1. Детализация тестов',
            metric: 'Индекс бессонницы ISI (insomnia) [старт / сохр]',
            last: `${last.event_start_insomnia || 0} / ${last.test_insomnia}`,
            prev: `${prev.event_start_insomnia || 0} / ${prev.test_insomnia}`,
            change: calcChange(Number(last.test_insomnia), Number(prev.test_insomnia)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },
        {
            category: '2.1. Детализация тестов',
            metric: 'Саркопения SARC-F (sarc-f) [старт / сохр]',
            last: `${last.event_start_sarc_f || 0} / ${last.test_sarc_f}`,
            prev: `${prev.event_start_sarc_f || 0} / ${prev.test_sarc_f}`,
            change: calcChange(Number(last.test_sarc_f), Number(prev.test_sarc_f)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },
        {
            category: '2.1. Детализация тестов',
            metric: 'Белковый щит (protein) [старт / сохр]',
            last: `${proteinLastStarts} / ${proteinLastSaves}`,
            prev: `${proteinPrevStarts} / ${proteinPrevSaves}`,
            change: calcChange(Number(proteinLastSaves), Number(proteinPrevSaves)),
            status: 'Активно',
            note: 'Старты в событиях / Сохраненные в test_results'
        },

        // 3. Активация
        {
            category: '3. Активация',
            metric: 'Активация: залогировали еду в первые 24 часа (чел)',
            last: Number(last.activated_users_24h),
            prev: Number(prev.activated_users_24h),
            change: calcChange(Number(last.activated_users_24h), Number(prev.activated_users_24h)),
            status: 'Активно',
            note: 'Первая запись NutritionLog в течение 24ч от регистрации'
        },
        {
            category: '3. Активация',
            metric: 'Конверсия в активацию первых 24ч (%)',
            last: calcPct(Number(last.activated_users_24h), Number(last.bot_reg_total)),
            prev: calcPct(Number(prev.activated_users_24h), Number(prev.bot_reg_total)),
            change: '-',
            status: 'Активно',
            note: 'activated_users_24h / bot_reg_total'
        },

        // 4. Удержание
        {
            category: '4. Удержание (Retention)',
            metric: 'Размер когорты (зарег. 7-14 дней назад)',
            last: Number(last.d7_cohort_size),
            prev: Number(prev.d7_cohort_size),
            change: calcChange(Number(last.d7_cohort_size), Number(prev.d7_cohort_size)),
            status: 'Активно',
            note: 'База для расчета Retention на 7-й день'
        },
        {
            category: '4. Удержание (Retention)',
            metric: 'Активные на 7-й день (D7 Active Users)',
            last: Number(last.d7_active_users),
            prev: Number(prev.d7_active_users),
            change: calcChange(Number(last.d7_active_users), Number(prev.d7_active_users)),
            status: 'Активно',
            note: 'Лог еды, сна, шагов, воды или теста на 7-й день и позже'
        },
        {
            category: '4. Удержание (Retention)',
            metric: 'Retention 7-го дня (D7 %)',
            last: calcPct(Number(last.d7_active_users), Number(last.d7_cohort_size)),
            prev: calcPct(Number(prev.d7_active_users), Number(prev.d7_cohort_size)),
            change: '-',
            status: 'Активно',
            note: 'd7_active_users / d7_cohort_size'
        },

        // 5. Монетизация и Пейвол
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Просмотры пейвола (события paywall_view всего)',
            last: Number(last.event_paywall_views || 0),
            prev: Number(prev.event_paywall_views || 0),
            change: calcChange(Number(last.event_paywall_views || 0), Number(prev.event_paywall_views || 0)),
            status: 'Активно',
            note: 'Показы экранов тарифов на портале и меню в боте'
        },
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Просмотры пейвола: портал / бот',
            last: `${last.event_paywall_portal || 0} / ${last.event_paywall_bot || 0}`,
            prev: `${prev.event_paywall_portal || 0} / ${prev.event_paywall_bot || 0}`,
            change: '-',
            status: 'Активно',
            note: 'Разбивка по источнику (portal vs telegram_bot)'
        },
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Клики «Оплатить» (события checkout_click)',
            last: Number(last.event_checkout_clicks || 0),
            prev: Number(prev.event_checkout_clicks || 0),
            change: calcChange(Number(last.event_checkout_clicks || 0), Number(prev.event_checkout_clicks || 0)),
            status: 'Активно',
            note: 'Нажатия на кнопки тарифов перед переходом к оплате'
        },
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Созданные заказы в БД (Transaction PENDING)',
            last: Number(last.checkout_clicks_pending),
            prev: Number(prev.checkout_clicks_pending),
            change: calcChange(Number(last.checkout_clicks_pending), Number(prev.checkout_clicks_pending)),
            status: 'Активно',
            note: 'Инициализированные платежи в платежных шлюзах'
        },
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Успешные оплаты (кол-во транзакций)',
            last: Number(last.successful_payments_count),
            prev: Number(prev.successful_payments_count),
            change: calcChange(Number(last.successful_payments_count), Number(prev.successful_payments_count)),
            status: 'Активно',
            note: 'Типы транзакций SUBSCRIPTION и TELEGRAM_STARS'
        },
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Конверсия клика в успешную оплату (%)',
            last: calcPct(Number(last.successful_payments_count), Number(last.event_checkout_clicks || last.checkout_clicks_pending || 0)),
            prev: calcPct(Number(prev.successful_payments_count), Number(prev.event_checkout_clicks || prev.checkout_clicks_pending || 0)),
            change: '-',
            status: 'Активно',
            note: 'successful_payments / checkout_clicks'
        },
        {
            category: '5. Монетизация и Пейвол',
            metric: 'Сумма успешных оплат (₽ / эквивалент)',
            last: `${Number(last.successful_payments_sum).toFixed(2)} ₽`,
            prev: `${Number(prev.successful_payments_sum).toFixed(2)} ₽`,
            change: calcChange(Number(last.successful_payments_sum), Number(prev.successful_payments_sum)),
            status: 'Активно',
            note: 'Фактическая выручка за период'
        },

        // 6. Сквозная атрибуция Instagram — Портал (source = 'portal', utm_source = 'instagram')
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Визиты (portal_visit)',
            last: Number(last.ig_portal_visits || 0),
            prev: Number(prev.ig_portal_visits || 0),
            change: calcChange(Number(last.ig_portal_visits || 0), Number(prev.ig_portal_visits || 0)),
            status: 'Активно',
            note: 'Все очищенные визиты портала с utm_source=instagram'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Уникальные посетители (session/user)',
            last: Number(last.ig_portal_unique_visitors || 0),
            prev: Number(prev.ig_portal_unique_visitors || 0),
            change: calcChange(Number(last.ig_portal_unique_visitors || 0), Number(prev.ig_portal_unique_visitors || 0)),
            status: 'Активно',
            note: 'COUNT(DISTINCT COALESCE(user_id, session_id)) на портале; НЕ суммировать с ботом без дедупликации'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Старты тестов (test_start)',
            last: Number(last.ig_portal_test_starts || 0),
            prev: Number(prev.ig_portal_test_starts || 0),
            change: calcChange(Number(last.ig_portal_test_starts || 0), Number(prev.ig_portal_test_starts || 0)),
            status: 'Активно',
            note: 'Знаменатель для конверсии в старт — ig_portal_visits'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Завершения тестов (test_complete)',
            last: Number(last.ig_portal_test_completes || 0),
            prev: Number(prev.ig_portal_test_completes || 0),
            change: calcChange(Number(last.ig_portal_test_completes || 0), Number(prev.ig_portal_test_completes || 0)),
            status: 'Активно',
            note: 'Первый расчёт за визит (без test_recalculate)'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Конверсия старт → завершение (%)',
            last: calcPct(Number(last.ig_portal_test_completes || 0), Number(last.ig_portal_test_starts || 0)),
            prev: calcPct(Number(prev.ig_portal_test_completes || 0), Number(prev.ig_portal_test_starts || 0)),
            change: '-',
            status: 'Активно',
            note: 'ig_portal_test_completes / ig_portal_test_starts'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Регистрации (portal_signup)',
            last: Number(last.ig_portal_signups || 0),
            prev: Number(prev.ig_portal_signups || 0),
            change: calcChange(Number(last.ig_portal_signups || 0), Number(prev.ig_portal_signups || 0)),
            status: 'Активно',
            note: 'Подтверждённые регистрации по email на портале с utm_source=instagram'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Переходы в Telegram (bot_click)',
            last: Number(last.ig_portal_bot_clicks || 0),
            prev: Number(prev.ig_portal_bot_clicks || 0),
            change: calcChange(Number(last.ig_portal_bot_clicks || 0), Number(prev.ig_portal_bot_clicks || 0)),
            status: 'Активно',
            note: 'Клики по ссылкам перехода из портала в бота (сохраняют utm_source=instagram)'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Конверсия визит → переход в Telegram (%)',
            last: calcPct(Number(last.ig_portal_bot_clicks || 0), Number(last.ig_portal_visits || 0)),
            prev: calcPct(Number(prev.ig_portal_bot_clicks || 0), Number(prev.ig_portal_visits || 0)),
            change: '-',
            status: 'Активно',
            note: 'ig_portal_bot_clicks / ig_portal_visits'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Просмотры платных предложений (paywall_view)',
            last: Number(last.ig_portal_paywall_views || 0),
            prev: Number(prev.ig_portal_paywall_views || 0),
            change: calcChange(Number(last.ig_portal_paywall_views || 0), Number(prev.ig_portal_paywall_views || 0)),
            status: 'Активно',
            note: 'Показы тарифов/пейвола на портале пользователям из Instagram'
        },
        {
            category: '6. Instagram → Портал',
            metric: 'Instagram Портал: Переходы к оплате (checkout_click)',
            last: Number(last.ig_portal_checkout_clicks || 0),
            prev: Number(prev.ig_portal_checkout_clicks || 0),
            change: calcChange(Number(last.ig_portal_checkout_clicks || 0), Number(prev.ig_portal_checkout_clicks || 0)),
            status: 'Активно',
            note: 'Клики по кнопкам оплаты на портале с utm_source=instagram'
        },

        // 7. Сквозная атрибуция Instagram — Telegram (source = 'telegram_bot', utm_source = 'instagram')
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Запуски бота (bot_start)',
            last: Number(last.ig_bot_starts || 0),
            prev: Number(prev.ig_bot_starts || 0),
            change: calcChange(Number(last.ig_bot_starts || 0), Number(prev.ig_bot_starts || 0)),
            status: 'Активно',
            note: 'Фактические команды /start в боте (НЕ равно кликам по ссылке в Instagram)'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Новые пользователи (bot_signup)',
            last: Number(last.ig_bot_new_users || 0),
            prev: Number(prev.ig_bot_new_users || 0),
            change: calcChange(Number(last.ig_bot_new_users || 0), Number(prev.ig_bot_new_users || 0)),
            status: 'Активно',
            note: 'Уникальные первичные регистрации в боте с utm_source=instagram (вкл. ig_bio и portal->bot)'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Повторные запуски (/start существующими)',
            last: Number(last.ig_bot_repeat_starts || 0),
            prev: Number(prev.ig_bot_repeat_starts || 0),
            change: calcChange(Number(last.ig_bot_repeat_starts || 0), Number(prev.ig_bot_repeat_starts || 0)),
            status: 'Активно',
            note: 'События bot_start с is_returning_user=true (источник привлечения User не перезаписан)'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Первое зарегистрированное питание (first_meal_logged)',
            last: Number(last.ig_bot_first_meal || 0),
            prev: Number(prev.ig_bot_first_meal || 0),
            change: calcChange(Number(last.ig_bot_first_meal || 0), Number(prev.ig_bot_first_meal || 0)),
            status: 'Активно',
            note: 'Активация пользователей, привлечённых из Instagram'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Конверсия новый пользователь → первое питание (%)',
            last: calcPct(Number(last.ig_bot_first_meal || 0), Number(last.ig_bot_new_users || 0)),
            prev: calcPct(Number(prev.ig_bot_first_meal || 0), Number(prev.ig_bot_new_users || 0)),
            change: '-',
            status: 'Активно',
            note: 'ig_bot_first_meal / ig_bot_new_users'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Просмотры платных предложений (paywall_view)',
            last: Number(last.ig_bot_paywall_views || 0),
            prev: Number(prev.ig_bot_paywall_views || 0),
            change: calcChange(Number(last.ig_bot_paywall_views || 0), Number(prev.ig_bot_paywall_views || 0)),
            status: 'Активно',
            note: 'Просмотры меню тарифов в боте пользователями из Instagram'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Переходы к оплате (checkout_click)',
            last: Number(last.ig_bot_checkout_clicks || 0),
            prev: Number(prev.ig_bot_checkout_clicks || 0),
            change: calcChange(Number(last.ig_bot_checkout_clicks || 0), Number(prev.ig_bot_checkout_clicks || 0)),
            status: 'Активно',
            note: 'Нажатия на кнопки оплаты в боте пользователями из Instagram'
        },
        {
            category: '7. Instagram → Telegram',
            metric: 'Instagram Telegram: Конверсия пейвол → клик оплаты (%)',
            last: calcPct(Number(last.ig_bot_checkout_clicks || 0), Number(last.ig_bot_paywall_views || 0)),
            prev: calcPct(Number(prev.ig_bot_checkout_clicks || 0), Number(prev.ig_bot_paywall_views || 0)),
            change: '-',
            status: 'Активно',
            note: 'ig_bot_checkout_clicks / ig_bot_paywall_views'
        }
    ];

    const escapeCsv = (val: any) => {
        const s = String(val ?? '');
        if (s.includes(';') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
            return '"' + s.split('"').join('""') + '"';
        }
        return s;
    };

    const csvLines: string[] = [];

    // Header 1: Main Funnel
    csvLines.push(['=== ОСНОВНАЯ ВОРОНКА VIReyou (PORTAL + BOT) ==='].map(escapeCsv).join(';'));
    const csvHeader = [
        'Категория',
        'Метрика',
        `Последние 7 дней (${lastRange})`,
        `Предыдущие 7 дней (${prevRange})`,
        'Динамика',
        'Статус в БД',
        'Примечание'
    ];
    csvLines.push(csvHeader.map(escapeCsv).join(';'));

    for (const item of funnelMetrics) {
        csvLines.push([
            item.category,
            item.metric,
            item.last,
            item.prev,
            item.change,
            item.status,
            item.note
        ].map(escapeCsv).join(';'));
    }

    // Spacer + Section 2: Top-5 Campaigns (filtered!)
    csvLines.push('');
    csvLines.push(['=== ТОП-5 КАМПАНИЙ ЗА 7 ДНЕЙ (БЕЗ ВНУТРЕННЕГО И ТЕСТОВОГО ТРАФИКА) ==='].map(escapeCsv).join(';'));

    const campHeader = [
        'Кампания (utm_campaign / start_param)',
        'Источник (utm_source)',
        'Канал (utm_medium)',
        'Визиты портала',
        'Старты тестов',
        'Завершено тестов',
        'Запуски бота',
        'Новые в боте',
        'Клики оплаты'
    ];
    csvLines.push(campHeader.map(escapeCsv).join(';'));

    if (topCampaigns.length > 0) {
        for (const c of topCampaigns) {
            csvLines.push([
                c.campaign,
                c.source,
                c.medium,
                c.visits,
                c.test_starts,
                c.test_completes,
                c.bot_starts,
                c.bot_signups,
                c.checkout_clicks
            ].map(escapeCsv).join(';'));
        }
    } else {
        csvLines.push([
            '(данные накапливаются: новые события с UTM метками)',
            '-',
            '-',
            0,
            0,
            0,
            0,
            0,
            0
        ].map(escapeCsv).join(';'));
    }

    // Spacer + Section 3: Full Channel Breakdown (source / medium / campaign / destination)
    csvLines.push('');
    csvLines.push(['=== ДЕТАЛИЗАЦИЯ ПО КАНАЛАМ (SOURCE / MEDIUM / CAMPAIGN / DESTINATION) ЗА 7 ДНЕЙ ==='].map(escapeCsv).join(';'));

    const breakdownHeader = [
        'Источник (utm_source)',
        'Канал (utm_medium)',
        'Кампания (utm_campaign)',
        'Платформа (destination)',
        'Визиты / Запуски (/start)',
        'Уникальные (в рамках платформы)',
        'Старты тестов',
        'Завершения тестов',
        'Регистрации (portal_signup / bot_signup)',
        'Повторные запуски бота',
        'Переходы в Telegram (bot_click)',
        'Первое питание (first_meal)',
        'Просмотры пейвола',
        'Клики оплаты'
    ];
    csvLines.push(breakdownHeader.map(escapeCsv).join(';'));

    for (const row of channelBreakdown) {
        csvLines.push([
            row.utm_source,
            row.utm_medium,
            row.utm_campaign,
            row.destination,
            row.entries_count,
            row.unique_actors,
            row.test_starts,
            row.test_completes,
            row.signups,
            row.repeat_bot_starts,
            row.bot_clicks,
            row.first_meals,
            row.paywall_views,
            row.checkout_clicks
        ].map(escapeCsv).join(';'));
    }

    // Spacer + Section 4: Non-destructive Traffic Classification (Meta scanners / crawlers / human)
    csvLines.push('');
    csvLines.push(['=== КЛАССИФИКАЦИЯ ТРАФИКА ПОРТАЛА (PORTAL_VISIT, НЕРАЗРУШАЮЩАЯ) ЗА 7 ДНЕЙ ==='].map(escapeCsv).join(';'));
    csvLines.push([
        'Источник (utm_source)',
        'Класс трафика (traffic_class)',
        'Визиты portal_visit',
        'Уникальные сессии',
        'В т.ч. In-App Browser',
        'Примечание'
    ].map(escapeCsv).join(';'));

    if (trafficClassBreakdown.length > 0) {
        for (const t of trafficClassBreakdown) {
            const note = t.traffic_class === 'confirmed_bot'
                ? 'Подтверждённый бот/сканер (UA/webdriver); не удалён из БД, показан отдельно'
                : t.traffic_class === 'suspected_bot'
                    ? 'Подозрительный трафик (>=2 независимых сигнала); НЕ исключается автоматически из воронки'
                    : t.traffic_class === 'human'
                        ? 'Обычный трафик (в т.ч. мобильный In-App Browser при отсутствии сигналов бота)'
                        : 'События до включения классификатора DEV-001';
            csvLines.push([
                t.utm_source,
                t.traffic_class,
                t.visits,
                t.unique_sessions,
                t.in_app_browser_visits,
                note
            ].map(escapeCsv).join(';'));
        }
    } else {
        csvLines.push(['(нет событий portal_visit за 7 дней)', '-', 0, 0, 0, 'Ожидаются новые визиты'].map(escapeCsv).join(';'));
    }

    const csvContent = '\uFEFF' + csvLines.join('\r\n');

    const dateStr = getFormattedDate();
    const fileName = options.testOutputPath
        ? path.basename(options.testOutputPath)
        : `vireyou_funnel_${dateStr}.csv`;

    const savedPaths: string[] = [];

    if (options.testOutputPath) {
        const outDir = path.dirname(options.testOutputPath);
        if (!fs.existsSync(outDir)) {
            fs.mkdirSync(outDir, { recursive: true });
        }
        fs.writeFileSync(options.testOutputPath, csvContent, 'utf8');
        savedPaths.push(options.testOutputPath);
        console.log(`[METRICS EXPORT] TEST export saved to: ${options.testOutputPath}`);
    } else {
        const gdriveDir = '/Users/mogilevandrei/Library/CloudStorage/GoogleDrive-mogilev.andrey@gmail.com/Мой диск/VIReyou/VIReyou_Аналитика';
        const localDir = path.resolve(__dirname, 'exports');

        // Local exports folder
        if (!fs.existsSync(localDir)) {
            fs.mkdirSync(localDir, { recursive: true });
        }
        const localFilePath = path.join(localDir, fileName);
        fs.writeFileSync(localFilePath, csvContent, 'utf8');
        savedPaths.push(localFilePath);

        // Google Drive
        if (fs.existsSync(gdriveDir)) {
            const gdriveFilePath = path.join(gdriveDir, fileName);
            fs.writeFileSync(gdriveFilePath, csvContent, 'utf8');
            savedPaths.push(gdriveFilePath);
            console.log(`[METRICS EXPORT] Successfully saved to Google Drive: ${gdriveFilePath}`);
        } else {
            console.warn(`[METRICS EXPORT] Google Drive directory not accessible: ${gdriveDir}`);
        }
    }

    console.log(`[METRICS EXPORT] Export completed: ${fileName}`);
    console.log(`[METRICS EXPORT] Saved to:\n - ${savedPaths.join('\n - ')}`);

    return {
        fileName,
        savedPaths,
        csvContent,
        topCampaignsCount: topCampaigns.length,
        channelBreakdownCount: channelBreakdown.length,
    };
}

if (require.main === module) {
    const testOutIdx = process.argv.indexOf('--test-output');
    const testOutputPath = testOutIdx !== -1 ? process.argv[testOutIdx + 1] : undefined;
    exportWeeklyMetrics({ testOutputPath })
        .then(() => process.exit(0))
        .catch(err => {
            console.error('[METRICS EXPORT] Fatal error:', err);
            process.exit(1);
        });
}

export { exportWeeklyMetrics };
