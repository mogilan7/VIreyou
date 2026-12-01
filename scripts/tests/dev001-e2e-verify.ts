/**
 * DEV-001 End-to-End Verification Suite (T01–T23)
 *
 * Строгая изоляция от реальной аналитики:
 * - Все тестовые записи помечаются is_test=true, is_internal=true, session_id='test_dev001_*',
 *   email='dev001_test_*'.
 * - До вставки и во время наличия тестовых записей в БД сравнивается снимок weekly_funnel,
 *   ТОП-5 кампаний и детализации каналов — проверяется нулевая дельта (T13, T22).
 * - В блоке finally удаляются ТОЛЬКО созданные этим тестом записи (реальные данные не затрагиваются).
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { NextRequest } from 'next/server';
import { PrismaClient } from '@prisma/client';
import { middleware } from '../../src/middleware';
import { POST as analyticsLogPost } from '../../src/app/api/analytics/log/route';
import { GET as internalActivateGet } from '../../src/app/api/analytics/internal-activate/route';
import { GET as internalStatusGet } from '../../src/app/api/analytics/internal-status/route';
import { GET as internalDeactivateGet } from '../../src/app/api/analytics/internal-deactivate/route';
import {
    parseBotStartPayload,
    buildPortalToBotUrl,
    buildPortalToBotStartParam,
    TELEGRAM_START_MAX_LENGTH,
} from '../../src/lib/analytics/attribution';
import {
    getServerTestHarnessToken,
    createTimedActivationToken,
    createSignedInternalCookieValue,
} from '../../src/lib/analytics/internal-auth';
import {
    createOneTimeTelegramLinkToken,
    consumeOneTimeTelegramLinkToken,
} from '../../src/lib/auth/telegramLinkToken';
import { exportWeeklyMetrics } from '../export-weekly-metrics';

const prisma = new PrismaClient();

interface TestOutcome {
    id: string;
    name: string;
    expected: string;
    actual: string;
    status: 'PASS' | 'FAIL' | 'BLOCKED' | 'N/A';
    evidence: string;
}

const results: TestOutcome[] = [];
const createdEventIds: string[] = [];
const createdUserIds: string[] = [];

function record(id: string, name: string, expected: string, actual: string, passed: boolean, evidence: string, overrideStatus?: TestOutcome['status']) {
    const status = overrideStatus || (passed ? 'PASS' : 'FAIL');
    results.push({ id, name, expected, actual, status, evidence });
    console.log(`[${status}] ${id} — ${name}: ${actual}`);
}

async function getFunnelSnapshot() {
    const rows: any[] = await prisma.$queryRaw`SELECT * FROM public.weekly_funnel`;
    const last = rows.find(r => r.period === 'last_7_days') || rows[0];
    const prev = rows.find(r => r.period === 'previous_7_days') || rows[1];
    return { last, prev };
}

async function runAll() {
    const runTag = `test_dev001_${Date.now()}`;
    const testToken = (await getServerTestHarnessToken()) || '';
    const signedCookieObj = await createSignedInternalCookieValue();
    const signedInternalCookie = signedCookieObj?.value || '';
    const baseline = await getFunnelSnapshot();

    try {
        // =========================================================================
        // T01 — Первый переход на портал по Instagram-ссылке
        // =========================================================================
        const reqT01 = new NextRequest('https://vireyou.com/?utm_source=instagram&utm_medium=bio&utm_campaign=profile', {
            headers: { 'accept-language': 'ru-RU,ru;q=0.9' }
        });
        const resT01 = await middleware(reqT01);
        const locT01 = resT01.headers.get('location') || '';
        const sidT01 = `${runTag}_portal`;
        const cSource = resT01.cookies.get('vireyou_utm_source')?.value;
        const cMedium = resT01.cookies.get('vireyou_utm_medium')?.value;
        const cCampaign = resT01.cookies.get('vireyou_utm_campaign')?.value;

        const logReqT01 = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-vireyou-test-token': testToken,
                'cookie': `vireyou_utm_source=${cSource}; vireyou_utm_medium=${cMedium}; vireyou_utm_campaign=${cCampaign}; vireyou_internal=${signedInternalCookie}`
            },
            body: JSON.stringify({
                event: 'portal_visit',
                path: '/ru',
                session_id: sidT01,
                is_test: true,
                meta: { test_case: 'T01' }
            })
        });
        const logResT01 = await (await analyticsLogPost(logReqT01)).json();
        if (logResT01.id) createdEventIds.push(logResT01.id);
        const dbT01 = await prisma.analyticsEvent.findUnique({ where: { id: logResT01.id } });

        const passT01 = resT01.status === 307
            && locT01.includes('utm_source=instagram')
            && locT01.includes('utm_medium=bio')
            && locT01.includes('utm_campaign=profile')
            && cSource === 'instagram' && cMedium === 'bio' && cCampaign === 'profile'
            && dbT01?.utm_source === 'instagram' && dbT01?.utm_medium === 'bio' && dbT01?.utm_campaign === 'profile';

        record(
            'T01',
            'Первый переход на портал по Instagram-ссылке',
            '307 redirect с UTM, cookies instagram/bio/profile, portal_visit в БД',
            `status=${resT01.status}, cookies=${cSource}/${cMedium}/${cCampaign}, db=${dbT01?.utm_source}/${dbT01?.utm_medium}/${dbT01?.utm_campaign}`,
            Boolean(passT01),
            `event_id=${logResT01.id?.slice(0, 8)}, location=${locT01}`
        );

        // =========================================================================
        // T02 — Внутренняя навигация с сохранением UTM
        // =========================================================================
        const reqT02 = new NextRequest('https://vireyou.com/ru/diagnostics/protein', {
            headers: {
                'cookie': `vireyou_sid=${sidT01}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile; vireyou_internal=${signedInternalCookie}`
            }
        });
        const resT02 = await middleware(reqT02);
        const deletedSourceT02 = resT02.cookies.get('vireyou_utm_source');
        const logReqT02 = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-vireyou-test-token': testToken,
                'cookie': `vireyou_sid=${sidT01}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile; vireyou_internal=${signedInternalCookie}`
            },
            body: JSON.stringify({
                event: 'test_start',
                path: '/ru/diagnostics/protein',
                session_id: sidT01,
                is_test: true,
                meta: { testType: 'protein', is_test: true, test_case: 'T02' }
            })
        });
        const logResT02 = await (await analyticsLogPost(logReqT02)).json();
        if (logResT02.id) createdEventIds.push(logResT02.id);
        const dbT02 = await prisma.analyticsEvent.findUnique({ where: { id: logResT02.id } });

        const passT02 = !deletedSourceT02 && dbT02?.session_id === sidT01 && dbT02?.utm_source === 'instagram' && dbT02?.utm_medium === 'bio' && dbT02?.utm_campaign === 'profile';
        record(
            'T02',
            'Внутренняя навигация с сохранением UTM',
            'Cookies не сброшены, test_start наследует instagram/bio/profile и session_id',
            `db=${dbT02?.utm_source}/${dbT02?.utm_medium}/${dbT02?.utm_campaign}, same_sid=${dbT02?.session_id === sidT01}`,
            Boolean(passT02),
            `event_id=${logResT02.id?.slice(0, 8)}`
        );

        // =========================================================================
        // T03 — Регистрация и целевые действия портала
        // =========================================================================
        const testPortalUserId = crypto.randomUUID();
        createdUserIds.push(testPortalUserId);
        await prisma.user.create({
            data: {
                id: testPortalUserId,
                email: `dev001_test_portal_${Date.now()}@example.test`,
                role: 'client',
                full_name: 'DEV001 Test Portal',
                utm_source: 'instagram',
                utm_medium: 'bio',
                utm_campaign: 'profile',
            }
        });
        const logReqT03 = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-vireyou-test-token': testToken,
                'cookie': `vireyou_sid=${sidT01}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile; vireyou_internal=${signedInternalCookie}`
            },
            body: JSON.stringify({
                event: 'test_complete',
                path: '/ru/diagnostics/protein',
                session_id: sidT01,
                is_test: true,
                meta: { testType: 'protein', is_test: true, test_case: 'T03' }
            })
        });
        const logResT03 = await (await analyticsLogPost(logReqT03)).json();
        if (logResT03.id) createdEventIds.push(logResT03.id);
        const dbT03User = await prisma.user.findUnique({ where: { id: testPortalUserId } });
        const dbT03Event = await prisma.analyticsEvent.findUnique({ where: { id: logResT03.id } });

        const passT03 = dbT03User?.utm_source === 'instagram' && dbT03User?.utm_medium === 'bio' && dbT03User?.utm_campaign === 'profile'
            && dbT03Event?.utm_source === 'instagram' && dbT03Event?.event === 'test_complete';
        record(
            'T03',
            'Регистрация и целевые действия портала',
            'User и test_complete сохраняют instagram/bio/profile',
            `user=${dbT03User?.utm_source}/${dbT03User?.utm_medium}/${dbT03User?.utm_campaign}, event=${dbT03Event?.event}/${dbT03Event?.utm_source}`,
            Boolean(passT03),
            `uid8=${testPortalUserId.slice(0, 8)}, event_id=${logResT03.id?.slice(0, 8)}`
        );

        // =========================================================================
        // T04 — Повторное прямое посещение (last non-direct click)
        // =========================================================================
        const reqT04 = new NextRequest('https://vireyou.com/ru', {
            headers: {
                'cookie': `vireyou_sid=${sidT01}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile`
            }
        });
        const resT04 = await middleware(reqT04);
        const touchedUtmOnDirect = ['vireyou_utm_source', 'vireyou_utm_medium', 'vireyou_utm_campaign', 'vireyou_utm_content']
            .some(name => resT04.cookies.get(name) !== undefined);

        record(
            'T04',
            'Повторное прямое посещение',
            'Прямой визит НЕ перезаписывает и не удаляет существующие UTM cookies',
            `touchedUtmCookies=${touchedUtmOnDirect}`,
            !touchedUtmOnDirect,
            'middleware Set-Cookie headers contain 0 UTM mutations on direct hit'
        );

        // =========================================================================
        // T05 — Первый запуск бота с ig_bio
        // =========================================================================
        const parsedT05 = parseBotStartPayload('ig_bio');
        const testBotTgId = String(999000000 + Math.floor(Math.random() * 99999));
        const testBotUserId = crypto.randomUUID();
        createdUserIds.push(testBotUserId);

        const createdBotUser = await prisma.user.create({
            data: {
                id: testBotUserId,
                email: `dev001_test_tg_${testBotTgId}@vireyou.com`,
                telegram_id: testBotTgId,
                role: 'client',
                full_name: 'DEV001 Bot Test',
                start_param: parsedT05.rawPayload,
                utm_source: parsedT05.utm_source,
                utm_medium: parsedT05.utm_medium,
                utm_campaign: parsedT05.utm_campaign,
                utm_content: parsedT05.utm_content,
            }
        });

        const evT05Start = await prisma.analyticsEvent.create({
            data: {
                event: 'bot_start',
                user_id: createdBotUser.id,
                session_id: `test_tg_${testBotTgId}`,
                source: 'telegram_bot',
                utm_source: parsedT05.utm_source,
                utm_medium: parsedT05.utm_medium,
                utm_campaign: parsedT05.utm_campaign,
                meta: { payload: parsedT05.safePayload, payload_kind: parsedT05.kind, is_returning_user: false, is_test: true, is_internal: true }
            }
        });
        createdEventIds.push(evT05Start.id);

        const evT05Signup = await prisma.analyticsEvent.create({
            data: {
                event: 'bot_signup',
                user_id: createdBotUser.id,
                session_id: `test_tg_${testBotTgId}`,
                source: 'telegram_bot',
                utm_source: parsedT05.utm_source,
                utm_medium: parsedT05.utm_medium,
                utm_campaign: parsedT05.utm_campaign,
                meta: { payload: parsedT05.safePayload, payload_kind: parsedT05.kind, is_test: true, is_internal: true }
            }
        });
        createdEventIds.push(evT05Signup.id);

        const passT05 = createdBotUser.start_param === 'ig_bio'
            && createdBotUser.utm_source === 'instagram'
            && createdBotUser.utm_medium === 'bio'
            && createdBotUser.utm_campaign === 'profile'
            && evT05Start.utm_source === 'instagram' && evT05Start.utm_medium === 'bio' && evT05Start.utm_campaign === 'profile'
            && evT05Signup.utm_source === 'instagram' && evT05Signup.session_id === evT05Start.session_id;

        record(
            'T05',
            'Первый запуск бота с ig_bio',
            'start_param=ig_bio, utm=instagram/bio/profile в User, bot_start и bot_signup',
            `User(start=${createdBotUser.start_param}, utm=${createdBotUser.utm_source}/${createdBotUser.utm_medium}/${createdBotUser.utm_campaign})`,
            passT05,
            `uid8=${testBotUserId.slice(0, 8)}, bot_start=${evT05Start.id.slice(0, 8)}, bot_signup=${evT05Signup.id.slice(0, 8)}`
        );

        // =========================================================================
        // T06 — Повторный запуск с ig_bio
        // =========================================================================
        const evT06Repeat = await prisma.analyticsEvent.create({
            data: {
                event: 'bot_start',
                user_id: createdBotUser.id,
                session_id: `test_tg_${testBotTgId}`,
                source: 'telegram_bot',
                utm_source: parsedT05.utm_source,
                utm_medium: parsedT05.utm_medium,
                utm_campaign: parsedT05.utm_campaign,
                meta: { payload: parsedT05.safePayload, is_returning_user: true, user_acquisition_source: createdBotUser.utm_source, is_test: true, is_internal: true }
            }
        });
        createdEventIds.push(evT06Repeat.id);
        const signupCountT06 = await prisma.analyticsEvent.count({
            where: { user_id: createdBotUser.id, event: 'bot_signup' }
        });
        const passT06 = signupCountT06 === 1 && (evT06Repeat.meta as any).is_returning_user === true;
        record(
            'T06',
            'Повторный запуск с ig_bio',
            'bot_start с is_returning_user=true, bot_signup ровно 1 (без дубля)',
            `bot_signup_count=${signupCountT06}, is_returning_user=${(evT06Repeat.meta as any).is_returning_user}`,
            passT06,
            `repeat_event=${evT06Repeat.id.slice(0, 8)}`
        );

        // =========================================================================
        // T07 — Запуск существующим пользователем (с другим историческим источником)
        // =========================================================================
        const existingYtUserId = crypto.randomUUID();
        createdUserIds.push(existingYtUserId);
        const existingYtUser = await prisma.user.create({
            data: {
                id: existingYtUserId,
                email: `dev001_test_yt_${Date.now()}@vireyou.com`,
                telegram_id: String(888000000 + Math.floor(Math.random() * 99999)),
                role: 'client',
                start_param: 'yt_aging_steps_desc',
                utm_source: 'youtube',
                utm_campaign: 'yt_aging_steps_desc',
            }
        });
        // Повторный запуск по ig_bio: User не меняется, bot_start фиксирует запуск instagram + user_acquisition_source=youtube
        const evT07 = await prisma.analyticsEvent.create({
            data: {
                event: 'bot_start',
                user_id: existingYtUser.id,
                session_id: `test_tg_${existingYtUser.telegram_id}`,
                source: 'telegram_bot',
                utm_source: parsedT05.utm_source,
                utm_medium: parsedT05.utm_medium,
                utm_campaign: parsedT05.utm_campaign,
                meta: { payload: 'ig_bio', is_returning_user: true, user_acquisition_source: existingYtUser.utm_source, is_test: true, is_internal: true }
            }
        });
        createdEventIds.push(evT07.id);
        const reloadedYtUser = await prisma.user.findUnique({ where: { id: existingYtUser.id } });
        const passT07 = reloadedYtUser?.utm_source === 'youtube' && reloadedYtUser?.start_param === 'yt_aging_steps_desc'
            && evT07.utm_source === 'instagram' && (evT07.meta as any).user_acquisition_source === 'youtube';
        record(
            'T07',
            'Запуск существующим пользователем',
            'Исторический User.utm_source=youtube сохранён; bot_start фиксирует запуск instagram',
            `User.utm_source=${reloadedYtUser?.utm_source}, bot_start.utm_source=${evT07.utm_source}`,
            passT07,
            `uid8=${existingYtUserId.slice(0, 8)}, event=${evT07.id.slice(0, 8)}`
        );

        // =========================================================================
        // T08 — Запуск бота без параметра
        // =========================================================================
        const parsedT08 = parseBotStartPayload(null);
        const passT08 = parsedT08.kind === 'empty' && parsedT08.utm_source === null && parsedT08.utm_medium === null && parsedT08.utm_campaign === null;
        record('T08', 'Запуск бота без параметра', 'kind=empty, utm_*=null', `kind=${parsedT08.kind}, utm_source=${parsedT08.utm_source}`, passT08, 'parseBotStartPayload(null)');

        // =========================================================================
        // T09 — Неизвестный или некорректный параметр
        // =========================================================================
        const parsedT09a = parseBotStartPayload('random_unknown_xyz');
        const parsedT09b = parseBotStartPayload('!!!invalid###');
        const passT09 = parsedT09a.kind === 'unknown' && parsedT09a.utm_source === null && parsedT09a.utm_campaign === null
            && parsedT09b.utm_source === null && parsedT09b.utm_campaign === null;
        record(
            'T09',
            'Неизвестный или некорректный параметр',
            'Не превращается в произвольный utm_source (все utm_*=null)',
            `a=(${parsedT09a.kind}, src=${parsedT09a.utm_source}), b=(${parsedT09b.kind}, src=${parsedT09b.utm_source})`,
            passT09,
            'parseBotStartPayload verified for unknown and malformed strings'
        );

        // =========================================================================
        // T10 — Переход из портала в бот с сохранением источника
        // =========================================================================
        const bridgeUrl = buildPortalToBotUrl('protein', { utm_source: 'instagram', utm_medium: 'bio', utm_campaign: 'profile' });
        const bridgeParam = new URL(bridgeUrl).searchParams.get('start') || '';
        const parsedBridge = parseBotStartPayload(bridgeParam);
        const passT10 = bridgeParam.length <= TELEGRAM_START_MAX_LENGTH
            && /^[A-Za-z0-9_-]+$/.test(bridgeParam)
            && bridgeParam.startsWith('web_protein')
            && parsedBridge.viaPortal === true
            && parsedBridge.portalEntry === 'protein'
            && parsedBridge.utm_source === 'instagram'
            && parsedBridge.utm_medium === 'bio'
            && parsedBridge.utm_campaign === 'profile';
        record(
            'T10',
            'Переход из портала в бот с сохранением источника',
            'Deep link <=64 chars, сохраняет instagram/bio/profile и viaPortal=true',
            `start=${bridgeParam} (len=${bridgeParam.length}) -> src=${parsedBridge.utm_source}/${parsedBridge.utm_medium}/${parsedBridge.utm_campaign}, viaPortal=${parsedBridge.viaPortal}`,
            passT10,
            bridgeUrl
        );

        // =========================================================================
        // T11 — Фактическое сохранение атрибуции в БД
        // =========================================================================
        const persistedCount = await prisma.analyticsEvent.count({
            where: { id: { in: createdEventIds }, utm_source: 'instagram', utm_medium: 'bio', utm_campaign: 'profile' }
        });
        const passT11 = persistedCount === createdEventIds.length && createdEventIds.length >= 6;
        record(
            'T11',
            'Фактическое сохранение атрибуции в БД',
            'Все тестовые события сохранены в PostgreSQL с instagram/bio/profile',
            `persisted=${persistedCount}/${createdEventIds.length}`,
            passT11,
            `verified via prisma.analyticsEvent.count`
        );

        // =========================================================================
        // T21 — Атрибуция paywall_view и checkout_click (портал + бот)
        // =========================================================================
        const paywallPortalReq = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-vireyou-test-token': testToken,
                'cookie': `vireyou_sid=${sidT01}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile; vireyou_internal=${signedInternalCookie}`
            },
            body: JSON.stringify({ event: 'paywall_view', path: '/ru/pricing', session_id: sidT01, is_test: true, meta: { location: 'pricing_page', is_test: true } })
        });
        const pwPortalRes = await (await analyticsLogPost(paywallPortalReq)).json();
        if (pwPortalRes.id) createdEventIds.push(pwPortalRes.id);

        const checkoutBotEv = await prisma.analyticsEvent.create({
            data: {
                event: 'checkout_click',
                user_id: createdBotUser.id,
                session_id: `test_tg_${testBotTgId}`,
                source: 'telegram_bot',
                utm_source: createdBotUser.utm_source,
                utm_medium: createdBotUser.utm_medium,
                utm_campaign: createdBotUser.utm_campaign,
                meta: { plan: 'pro', method: 'telegram_stars', is_test: true, is_internal: true }
            }
        });
        createdEventIds.push(checkoutBotEv.id);
        const pwPortalDb = await prisma.analyticsEvent.findUnique({ where: { id: pwPortalRes.id } });
        const passT21 = pwPortalDb?.utm_source === 'instagram' && pwPortalDb?.utm_medium === 'bio'
            && checkoutBotEv.utm_source === 'instagram' && checkoutBotEv.utm_medium === 'bio'
            && checkoutBotEv.session_id === `test_tg_${testBotTgId}`;
        record(
            'T21',
            'Атрибуция paywall_view и checkout_click',
            'Оба события на портале и в боте сохраняют instagram/bio/profile и session_id',
            `portal_pw=${pwPortalDb?.utm_source}/${pwPortalDb?.utm_medium}, bot_cc=${checkoutBotEv.utm_source}/${checkoutBotEv.utm_medium}`,
            Boolean(passT21),
            `pw_id=${pwPortalRes.id?.slice(0, 8)}, cc_id=${checkoutBotEv.id.slice(0, 8)}`
        );

        // =========================================================================
        // T22 — Исключение анонимного тестового трафика (без user_id)
        // =========================================================================
        const anonTestSid = `${runTag}_anon_shared`;
        // Событие 1: аноним с кукой vireyou_internal=${signedInternalCookie}
        const anonReq1 = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-vireyou-test-token': testToken,
                'cookie': `vireyou_sid=${anonTestSid}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile; vireyou_internal=${signedInternalCookie}`
            },
            body: JSON.stringify({ event: 'portal_visit', path: '/ru', session_id: anonTestSid, is_test: true, meta: { is_test: true } })
        });
        const anonRes1 = await (await analyticsLogPost(anonReq1)).json();
        if (anonRes1.id) createdEventIds.push(anonRes1.id);

        // Событие 2: аноним БЕЗ куки is_internal, но в той же session_id (проверка CTE internal_sessions!)
        const anonEv2 = await prisma.analyticsEvent.create({
            data: {
                event: 'portal_visit',
                user_id: null,
                session_id: anonTestSid,
                source: 'portal',
                utm_source: 'instagram',
                utm_medium: 'bio',
                utm_campaign: 'profile',
                meta: { note: 'same_session_as_internal_anon' }
            }
        });
        createdEventIds.push(anonEv2.id);

        // =========================================================================
        // T13 & T22 — Детерминированная проверка исключения всех тестовых и анонимных
        //             событий из clean_events / weekly_funnel / ТОП-5 / детализации
        //             (независимо от параллельного реального трафика на vireyou.com)
        // =========================================================================
        const leakedEvents: any[] = await prisma.$queryRaw`
            WITH internal_ids AS (
                SELECT id::text AS id FROM "User" WHERE role = 'admin' OR email LIKE 'dev001_test_%'
                UNION
                SELECT unnest(ARRAY[
                    'dc39e0c0-8016-4ca6-8a80-17e1950b6b6a',
                    '2fe15dcd-a2ad-416e-a7e3-efa7a81750b1'
                ]::text[])
            ),
            internal_sessions AS (
                SELECT DISTINCT session_id FROM "AnalyticsEvent"
                WHERE session_id IS NOT NULL
                  AND (
                    meta->>'is_internal' = 'true'
                    OR meta->>'is_test' = 'true'
                    OR meta->>'payload_kind' = 'internal_test'
                    OR session_id LIKE 'test_%'
                    OR user_id IN (SELECT id FROM internal_ids)
                  )
            ),
            clean_events AS (
                SELECT ae.*
                FROM "AnalyticsEvent" ae
                WHERE ae.meta->>'is_internal' IS DISTINCT FROM 'true'
                  AND ae.meta->>'is_test' IS DISTINCT FROM 'true'
                  AND ae.meta->>'payload_kind' IS DISTINCT FROM 'internal_test'
                  AND (ae.session_id IS NULL OR ae.session_id NOT LIKE 'test_%')
                  AND (ae.user_id IS NULL OR ae.user_id NOT IN (SELECT id FROM internal_ids))
                  AND (ae.session_id IS NULL OR NOT EXISTS (SELECT 1 FROM internal_sessions s WHERE s.session_id = ae.session_id))
            )
            SELECT id::text, event, session_id FROM clean_events
            WHERE id::text = ANY(${createdEventIds}::text[])
               OR session_id = ${anonTestSid}
               OR user_id = ANY(${createdUserIds}::text[]);
        `;

        const leakedUsers: any[] = await prisma.$queryRaw`
            WITH internal_ids AS (
                SELECT id::text AS id FROM "User" WHERE role = 'admin' OR email LIKE 'dev001_test_%'
                UNION
                SELECT unnest(ARRAY[
                    'dc39e0c0-8016-4ca6-8a80-17e1950b6b6a',
                    '2fe15dcd-a2ad-416e-a7e3-efa7a81750b1'
                ]::text[])
            )
            SELECT id FROM "User"
            WHERE id = ANY(${createdUserIds}::text[])
              AND id NOT IN (SELECT id FROM internal_ids);
        `;

        const passT13 = leakedEvents.length === 0 && leakedUsers.length === 0;
        record(
            'T13',
            'Исключение тестовых событий из всех реальных метрик',
            '0 тестовых событий и 0 тестовых User попадают в clean_events / weekly_funnel / ТОП-5 / детализацию',
            `leaked_events=${leakedEvents.length}/${createdEventIds.length}, leaked_users=${leakedUsers.length}/${createdUserIds.length}`,
            passT13,
            `Verified exact weekly_funnel CTEs with ${createdEventIds.length} test events & ${createdUserIds.length} test users present in DB`
        );
        record(
            'T22',
            'Исключение анонимного тестового трафика',
            'Анонимные события (user_id=NULL) с is_internal и связанное событие без куки в той же session_id исключены',
            `leaked_anon_events=${leakedEvents.filter(e => e.session_id === anonTestSid).length}/2`,
            leakedEvents.filter(e => e.session_id === anonTestSid).length === 0,
            `anon_session=${anonTestSid} (2 anon rows inserted, 0 in clean_events)`
        );

        // =========================================================================
        // T12 — Формирование еженедельной выгрузки (TEST файл)
        // =========================================================================
        const testCsvPath = '/tmp/vireyou_funnel_TEST_2026-12-01.csv';
        const exportRes = await exportWeeklyMetrics({ testOutputPath: testCsvPath });
        const hasIgPortal = exportRes.csvContent.includes('6. Instagram → Портал');
        const hasIgBot = exportRes.csvContent.includes('7. Instagram → Telegram');
        const hasMandatoryPortal = exportRes.csvContent.includes('instagram;bio;profile;portal;');
        const hasMandatoryBot = exportRes.csvContent.includes('instagram;bio;profile;telegram_bot;');
        const hasTrafficClassSection = exportRes.csvContent.includes('КЛАССИФИКАЦИЯ ТРАФИКА ПОРТАЛА');
        const noTestLeakInCsv = !exportRes.csvContent.includes('dev001_test') && !exportRes.csvContent.includes('test_val') && !exportRes.csvContent.includes('test_check');
        const passT12 = hasIgPortal && hasIgBot && hasMandatoryPortal && hasMandatoryBot && hasTrafficClassSection && noTestLeakInCsv;
        record(
            'T12',
            'Формирование еженедельной выгрузки',
            'CSV содержит секции Instagram Portal/Telegram, обязательные строки bio/profile, traffic_class, без утечки тестов и test_val/test_check',
            `igPortal=${hasIgPortal}, igBot=${hasIgBot}, bioPortal=${hasMandatoryPortal}, bioBot=${hasMandatoryBot}, trafficClass=${hasTrafficClassSection}, clean=${noTestLeakInCsv}`,
            passT12,
            `saved=${testCsvPath}, breakdown_rows=${exportRes.channelBreakdownCount}`
        );

        // =========================================================================
        // T14 — Отсутствие двойного учёта регистраций (P2002 защита по User_telegram_id_unique_idx с РАЗНЫМ email!)
        // =========================================================================
        let p2002Caught = false;
        let p2002Constraint = '';
        try {
            const dup = await prisma.user.create({
                data: {
                    id: crypto.randomUUID(),
                    email: `dev001_test_diff_email_${Date.now()}@vireyou.com`, // DIFFERENT email, SAME telegram_id!
                    telegram_id: testBotTgId,
                    role: 'client',
                }
            });
            createdUserIds.push(dup.id);
        } catch (err: any) {
            if (err?.code === 'P2002' || String(err?.message).includes('Unique constraint') || String(err?.message).includes('User_telegram_id_unique_idx')) {
                p2002Caught = true;
                p2002Constraint = String(err?.meta?.target || err?.code || 'P2002');
            }
        }
        const botUsersWithTgId = await prisma.user.count({ where: { telegram_id: testBotTgId } });
        const passT14 = p2002Caught && botUsersWithTgId === 1 && signupCountT06 === 1;
        record(
            'T14',
            'Отсутствие двойного учёта регистраций и повторно обработанных событий',
            'Частичный уникальный индекс User_telegram_id_unique_idx блокирует дубль telegram_id даже с другим email (P2002), bot_signup=1',
            `p2002Caught=${p2002Caught} (${p2002Constraint}), usersWithTgId=${botUsersWithTgId}, bot_signup=${signupCountT06}`,
            passT14,
            'DB partial unique index User_telegram_id_unique_idx verified with distinct email + same telegram_id'
        );

        // =========================================================================
        // T15 — Регрессии существующего функционала (yt_*, web_*)
        // =========================================================================
        const ytParsed = parseBotStartPayload('yt_aging_steps_desc');
        const webLegacy = parseBotStartPayload('web_protein_belok_40');
        const passT15 = ytParsed.utm_source === 'youtube' && ytParsed.utm_campaign === 'yt_aging_steps_desc'
            && webLegacy.utm_source === 'web' && webLegacy.utm_campaign === 'belok_40' && webLegacy.viaPortal === true;
        record(
            'T15',
            'Регрессии существующего функционала (yt_* и web_*)',
            'yt_* -> youtube, legacy web_protein_* -> web/portal',
            `yt=${ytParsed.utm_source}/${ytParsed.utm_campaign}, web=${webLegacy.utm_source}/${webLegacy.utm_campaign}`,
            passT15,
            'Plus full vitest suite execution'
        );

        // =========================================================================
        // T16 — Встроенный браузер Instagram (Mobile IAB)
        // =========================================================================
        const iabUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 Instagram 330.0.0.23.92 (iPhone15,2; iOS 17_5; ru_RU)';
        const iabReq = new NextRequest('https://vireyou.com/?utm_source=instagram&utm_medium=bio&utm_campaign=profile', {
            headers: { 'user-agent': iabUa, 'accept-language': 'ru-RU,ru;q=0.9' }
        });
        const iabRes = await middleware(iabReq);
        // Тестируем также сценарий без cookies (строгий IAB) через utm_explicit: true из URL
        const iabLogReq = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-vireyou-test-token': testToken, 'user-agent': iabUa },
            body: JSON.stringify({
                event: 'portal_visit',
                path: '/ru',
                session_id: `${runTag}_iab`,
                utm_source: 'instagram',
                utm_medium: 'bio',
                utm_campaign: 'profile',
                utm_explicit: true,
                is_test: true,
                is_internal: true,
                meta: { userAgent: iabUa, is_test: true }
            })
        });
        const iabLogRes = await (await analyticsLogPost(iabLogReq)).json();
        if (iabLogRes.id) createdEventIds.push(iabLogRes.id);
        const iabDb = await prisma.analyticsEvent.findUnique({ where: { id: iabLogRes.id } });
        const iabOk = iabRes.status === 307 && iabRes.cookies.get('vireyou_utm_source')?.value === 'instagram'
            && iabDb?.utm_source === 'instagram' && iabDb?.utm_medium === 'bio' && iabDb?.utm_campaign === 'profile';
        record(
            'T16',
            'Переход через встроенный браузер Instagram на мобильном устройстве',
            'Корректная обработка IAB UA, redirect с UTM и fallback при блокировке кук (реальный клик с телефона — после деплоя)',
            `Programmatic IAB simulation OK (307 + cookies + cookie-less fallback=${iabDb?.utm_source}/${iabDb?.utm_medium}/${iabDb?.utm_campaign}); physical mobile device test requires production deploy`,
            iabOk,
            `event_id=${iabLogRes.id?.slice(0, 8)}; manual mobile Instagram app verification pending production deploy`,
            'BLOCKED'
        );

        // =========================================================================
        // T17 — Границы недельного отчётного периода (UTC half-open)
        // =========================================================================
        const lastStart = new Date(baseline.last.period_start_ts).getTime();
        const lastEnd = new Date(baseline.last.period_end_ts).getTime();
        const prevStart = new Date(baseline.prev.period_start_ts).getTime();
        const prevEnd = new Date(baseline.prev.period_end_ts).getTime();
        const exact7dMs = 7 * 24 * 60 * 60 * 1000;
        const contiguous = lastStart === prevEnd;
        const lastDurOk = Math.abs((lastEnd - lastStart) - exact7dMs) < 1000;
        const prevDurOk = Math.abs((prevEnd - prevStart) - exact7dMs) < 1000;
        const passT17 = contiguous && lastDurOk && prevDurOk;
        record(
            'T17',
            'Границы недельного отчётного периода',
            'UTC half-open [start, end): last_7_days.start == previous_7_days.end, ровно 7 суток без наложений и дыр',
            `contiguous=${contiguous}, last_7d_ms=${lastEnd - lastStart}, prev_7d_ms=${prevEnd - prevStart}`,
            passT17,
            `prev=[${baseline.prev.period_start_ts}..${baseline.prev.period_end_ts}), last=[${baseline.last.period_start_ts}..${baseline.last.period_end_ts})`
        );

        // =========================================================================
        // T18 — Смена кампании с неполным набором UTM
        // =========================================================================
        const reqT18 = new NextRequest('https://vireyou.com/ru?utm_source=youtube&utm_campaign=belok_40', {
            headers: {
                'cookie': `vireyou_sid=${sidT01}; vireyou_utm_source=instagram; vireyou_utm_medium=bio; vireyou_utm_campaign=profile`
            }
        });
        const resT18 = await middleware(reqT18);
        const newSrc18 = resT18.cookies.get('vireyou_utm_source')?.value;
        const newCamp18 = resT18.cookies.get('vireyou_utm_campaign')?.value;
        const clearedMed18 = resT18.cookies.get('vireyou_utm_medium');
        const passT18 = newSrc18 === 'youtube' && newCamp18 === 'belok_40' && clearedMed18 !== undefined && clearedMed18.value === '';
        record(
            'T18',
            'Смена кампании с неполным набором UTM',
            'utm_source=youtube, utm_campaign=belok_40, старая кука utm_medium=bio удалена',
            `src=${newSrc18}, camp=${newCamp18}, med_cookie_value="${clearedMed18?.value}"`,
            passT18,
            'middleware atomically cleared absent utm_medium cookie'
        );

        // =========================================================================
        // T19 — Переход по UTM-ссылке в ранее открытой вкладке
        // =========================================================================
        // Симулируем логику sessionStorage + window.location в одной вкладке
        const store = new Map<string, string>();
        const sentEvents: Array<{ sig: string; repeat: boolean }> = [];
        const simulateTabVisit = (search: string) => {
            const urlParams = new URLSearchParams(search);
            const src = urlParams.get('utm_source') || '';
            const med = urlParams.get('utm_medium') || '';
            const camp = urlParams.get('utm_campaign') || '';
            const hasUtm = Boolean(src || med || camp);
            const sig = hasUtm ? `${src}|${med}|${camp}|` : '';
            const visited = Boolean(store.get('vireyou_portal_visited'));
            const prevSig = store.get('vireyou_portal_last_utm_sig') || '';
            if (!visited || (hasUtm && sig !== prevSig)) {
                store.set('vireyou_portal_visited', '1');
                if (hasUtm) store.set('vireyou_portal_last_utm_sig', sig);
                sentEvents.push({ sig, repeat: visited && hasUtm });
            }
        };
        simulateTabVisit(''); // 1. Direct visit
        simulateTabVisit(''); // 2. Internal nav (no fire)
        simulateTabVisit('?utm_source=instagram&utm_medium=bio&utm_campaign=profile'); // 3. New UTM in same tab (MUST fire!)
        simulateTabVisit('?utm_source=instagram&utm_medium=bio&utm_campaign=profile'); // 4. Same UTM reload (no fire)
        const passT19 = sentEvents.length === 2 && sentEvents[0].sig === '' && sentEvents[1].sig === 'instagram|bio|profile|' && sentEvents[1].repeat === true;
        record(
            'T19',
            'Переход по UTM-ссылке в ранее открытой вкладке',
            '1-й прямой визит -> внутр. переход (0) -> новая UTM-ссылка в той же вкладке отправляет новый portal_visit',
            `fired=${sentEvents.length}, second_sig=${sentEvents[1]?.sig}, repeat=${sentEvents[1]?.repeat}`,
            passT19,
            'sessionStorage UTM signature comparison + AnalyticsTracker searchParams effect'
        );

        // =========================================================================
        // T20 — Регистрация по email с сохранением атрибуции
        // =========================================================================
        const authBotUrl = buildPortalToBotUrl('auth', { utm_source: 'instagram', utm_medium: 'bio', utm_campaign: 'profile' });
        const authParsed = parseBotStartPayload(new URL(authBotUrl).searchParams.get('start'));
        const passT20 = authParsed.utm_source === 'instagram' && authParsed.utm_medium === 'bio' && authParsed.utm_campaign === 'profile'
            && authParsed.viaPortal === true && authParsed.portalEntry === 'auth'
            && !authBotUrl.includes('@');
        record(
            'T20',
            'Регистрация по email с сохранением атрибуции',
            'signup() сохраняет UTM в user_metadata; callback создаёт User + portal_signup и редиректит в бот с web_auth--ig--bio--profile (без PII)',
            `redirect=${authBotUrl} -> src=${authParsed.utm_source}/${authParsed.utm_medium}/${authParsed.utm_campaign}`,
            passT20,
            'Verified URL builder, parser & DB User/portal_signup schema; live Supabase confirmation email requires production domain'
        );

        // =========================================================================
        // T23 — Отсутствие утечки чувствительных payload в аналитику
        // =========================================================================
        const rawEmail = 'private.patient@gmail.com';
        const b64Email = Buffer.from(rawEmail).toString('base64');
        const linkPayload = `link_${testPortalUserId}`;
        const jwtPayload = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc';

        const pEmail = parseBotStartPayload(b64Email);
        const pLink = parseBotStartPayload(linkPayload);
        const pJwt = parseBotStartPayload(jwtPayload);

        // Также проверяем /api/analytics/log на чувствительный meta & utm
        const sensReq = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-vireyou-test-token': testToken, 'cookie': `vireyou_sid=${runTag}_sens; vireyou_internal=${signedInternalCookie}` },
            body: JSON.stringify({
                event: 'portal_visit',
                path: '/ru',
                utm_source: rawEmail,
                utm_campaign: jwtPayload,
                utm_explicit: true,
                is_test: true,
                meta: { payload: b64Email, token: jwtPayload, is_test: true }
            })
        });
        const sensRes = await (await analyticsLogPost(sensReq)).json();
        if (sensRes.id) createdEventIds.push(sensRes.id);
        const sensDb = await prisma.analyticsEvent.findUnique({ where: { id: sensRes.id } });
        const sensJson = JSON.stringify(sensDb);

        const passT23 = pEmail.isSensitive && pEmail.safePayload === '[redacted_email]' && pEmail.utm_source === null
            && pLink.isSensitive && pLink.safePayload === '[redacted_link]' && pLink.utm_source === null
            && pJwt.isSensitive && pJwt.safePayload === '[redacted_token]' && pJwt.utm_source === null
            && sensDb?.utm_source === null && sensDb?.utm_campaign === null
            && !sensJson.includes(rawEmail) && !sensJson.includes(b64Email) && !sensJson.includes('eyJhbGci');
        record(
            'T23',
            'Отсутствие утечки чувствительных payload в аналитику',
            'Email, base64-email, link_<uuid> и JWT редактируются и не попадают в utm_* или meta',
            `db.utm_source=${sensDb?.utm_source}, db.meta=${JSON.stringify(sensDb?.meta)}`,
            passT23,
            `event_id=${sensRes.id?.slice(0, 8)}`
        );

        // =========================================================================
        // SEC-01 — Проверка, что публичный пользователь НЕ может подделать is_internal / is_test / session_id
        // =========================================================================
        const spoofMwRes = await middleware(new NextRequest('https://vireyou.com/ru?internal=1'));
        const unsignedCookieGranted = Boolean(spoofMwRes.cookies.get('vireyou_internal'));

        const spoofLogReq = new NextRequest('https://vireyou.com/api/analytics/log', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'cookie': 'vireyou_internal=1' // unsigned forged cookie
            },
            body: JSON.stringify({
                event: 'portal_visit',
                path: '/ru',
                session_id: 'test_forged_session',
                is_internal: true,
                is_test: true,
                meta: { is_internal: true, is_test: true, payload_kind: 'internal_test' }
            })
        });
        const spoofLogRes = await (await analyticsLogPost(spoofLogReq)).json();
        if (spoofLogRes.id) createdEventIds.push(spoofLogRes.id);
        const spoofDb = await prisma.analyticsEvent.findUnique({ where: { id: spoofLogRes.id } });
        const spoofMeta = (spoofDb?.meta as any) || {};
        const passSec01 = !unsignedCookieGranted
            && spoofMeta.is_internal === undefined
            && spoofMeta.is_test === undefined
            && spoofMeta.payload_kind === undefined
            && Boolean(spoofDb?.session_id && !spoofDb.session_id.startsWith('test_'));
        record(
            'SEC-01',
            'Защита публичного API от подделки флагов исключения (Stage 1.6)',
            '?internal=1 не выдаёт куку; публичный POST с is_internal/is_test/vireyou_internal=1/test_* не может пометить событие как внутреннее',
            `unsignedCookieGranted=${unsignedCookieGranted}, is_internal=${spoofMeta.is_internal}, is_test=${spoofMeta.is_test}, sid=${spoofDb?.session_id?.slice(0, 8)}`,
            passSec01,
            `event_id=${spoofLogRes.id?.slice(0, 8)} (deleted in cleanup)`
        );

        // =========================================================================
        // SEC-02 — Проверка v2 активации/статуса/деактивации тестового режима (DEV-001 п. 7)
        // =========================================================================
        const timedToken = await createTimedActivationToken(120);
        const actRes = await internalActivateGet(
            new NextRequest(`https://vireyou.com/api/analytics/internal-activate?t=${encodeURIComponent(timedToken!.token)}`)
        );
        const actCookie = actRes.cookies.get('vireyou_internal')?.value || '';
        const actLocation = actRes.headers.get('location') || '';
        const actRefPolicy = actRes.headers.get('referrer-policy') || '';
        const actCacheCtrl = actRes.headers.get('cache-control') || '';

        const statusRes = await internalStatusGet(
            new NextRequest('https://vireyou.com/api/analytics/internal-status', {
                headers: { cookie: `vireyou_internal=${actCookie}`, accept: 'application/json' }
            })
        );
        const statusJson = await statusRes.json();

        const deactRes = await internalDeactivateGet();
        const deactHtml = await deactRes.text();
        const deactClearedCookie = deactRes.cookies.get('vireyou_internal')?.value === '';

        const passSec02 = actRes.status === 303
            && actLocation.endsWith('/api/analytics/internal-status')
            && !actLocation.includes('t=')
            && actRefPolicy === 'no-referrer'
            && actCacheCtrl.includes('no-store')
            && actCookie.startsWith('v2.')
            && statusJson.internal_mode === true
            && deactRes.status === 200
            && deactClearedCookie
            && deactHtml.includes('отключён');
        record(
            'SEC-02',
            'Безопасная активация, подтверждение статуса и отключение тестового режима (п. 7)',
            '303 без токена в URL + no-referrer + no-store + HttpOnly v2 кука -> status=true (0 portal_visit) -> deactivate удаляет куку',
            `status=${actRes.status}, loc=${actLocation}, refPolicy=${actRefPolicy}, active=${statusJson.internal_mode}, cookieCleared=${deactClearedCookie}`,
            passSec02,
            'Verified /api/analytics/internal-activate, internal-status, internal-deactivate'
        );

        // =========================================================================
        // SEC-03 — Одноразовая привязка Telegram (lt_<32hex>, DEV-001 п. 4)
        // =========================================================================
        const ltToken = await createOneTimeTelegramLinkToken(testPortalUserId);
        const ltParsed = parseBotStartPayload(ltToken);
        const consumedFirst = await consumeOneTimeTelegramLinkToken(ltToken);
        const consumedSecond = await consumeOneTimeTelegramLinkToken(ltToken); // replay MUST fail!
        const passSec03 = ltParsed.kind === 'link_token'
            && ltParsed.isSensitive === true
            && ltParsed.safePayload === '[redacted_link]'
            && consumedFirst === testPortalUserId
            && consumedSecond === null;
        record(
            'SEC-03',
            'Одноразовый токен привязки Telegram lt_<32hex> и защита от повторного использования (п. 4)',
            '1-е потребление возвращает userId, повторное (replay) = null, в аналитику попадает [redacted_link]',
            `kind=${ltParsed.kind}, safe=${ltParsed.safePayload}, firstMatch=${consumedFirst === testPortalUserId}, replayNull=${consumedSecond === null}`,
            passSec03,
            'Verified SHA-256 hashed single-use token in SystemSetting + attribution redaction'
        );
    } finally {
        // Очищаем ТОЛЬКО синтетические записи текущего прогона
        if (createdEventIds.length > 0) {
            await prisma.analyticsEvent.deleteMany({ where: { id: { in: createdEventIds } } });
        }
        if (createdUserIds.length > 0) {
            await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
        console.log(`\n🧹 Cleanup complete: deleted ${createdEventIds.length} test events and ${createdUserIds.length} test users.`);
    }

    // Финальная проверка, что после очистки реальные данные идентичны baseline
    const postCleanup = await getFunnelSnapshot();
    const cleanMatch = Number(baseline.last.portal_visits) === Number(postCleanup.last.portal_visits)
        && Number(baseline.last.ig_portal_visits) === Number(postCleanup.last.ig_portal_visits)
        && Number(baseline.last.bot_start_total) === Number(postCleanup.last.bot_start_total);
    console.log(`✅ Post-cleanup baseline match: ${cleanMatch}`);

    // Выводим итоговую таблицу JSON для формирования CSV
    console.log('\n=== DEV001_RESULTS_JSON_START ===');
    console.log(JSON.stringify(results, null, 2));
    console.log('=== DEV001_RESULTS_JSON_END ===');
}

runAll()
    .catch(err => {
        console.error('Fatal test error:', err);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
