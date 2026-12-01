import { describe, it, expect } from 'vitest';
import {
    parseBotStartPayload,
    buildPortalToBotStartParam,
    buildPortalToBotUrl,
    normalizePortalUtm,
    extractUtmFromSearchParams,
    hasIncomingUtmCampaign,
    isSensitiveValue,
    TELEGRAM_START_MAX_LENGTH,
} from '../attribution';
import {
    createTimedActivationToken,
    verifyInternalActivationToken,
    createSignedInternalCookieValue,
    verifySignedInternalCookie,
    inspectSignedInternalCookie,
    getServerTestHarnessToken,
    verifyServerTestHarnessToken,
} from '../internal-auth';
import { classifyPortalTraffic } from '../bot-classifier';

describe('DEV-001 Centralized Attribution Module', () => {
    describe('Instagram canonical normalization (Portal & Bot)', () => {
        it('normalizes published portal Instagram link to instagram / bio / profile', () => {
            const url = new URL('https://vireyou.com/?utm_source=instagram&utm_medium=bio&utm_campaign=profile');
            expect(hasIncomingUtmCampaign(url.searchParams)).toBe(true);
            const utm = extractUtmFromSearchParams(url.searchParams);
            expect(utm).toEqual({
                utm_source: 'instagram',
                utm_medium: 'bio',
                utm_campaign: 'profile',
                utm_content: null,
            });
        });

        it('parses published Telegram link start=ig_bio to exact same instagram / bio / profile', () => {
            const parsed = parseBotStartPayload('ig_bio');
            expect(parsed.kind).toBe('marketing');
            expect(parsed.isMarketing).toBe(true);
            expect(parsed.isSensitive).toBe(false);
            expect(parsed.viaPortal).toBe(false);
            expect(parsed.rawPayload).toBe('ig_bio');
            expect(parsed.safePayload).toBe('ig_bio');
            expect(parsed.utm_source).toBe('instagram');
            expect(parsed.utm_medium).toBe('bio');
            expect(parsed.utm_campaign).toBe('profile');
            expect(parsed.utm_content).toBeNull();
        });

        it('parses structured ig_* variants (reels, stories, post, shorts, custom)', () => {
            const reels = parseBotStartPayload('ig_reels_mpk_lestnica');
            expect(reels.utm_source).toBe('instagram');
            expect(reels.utm_medium).toBe('reels');
            expect(reels.utm_campaign).toBe('mpk_lestnica');

            const stories = parseBotStartPayload('ig_stories_belok_40');
            expect(stories.utm_source).toBe('instagram');
            expect(stories.utm_medium).toBe('stories');
            expect(stories.utm_campaign).toBe('belok_40');

            const other = parseBotStartPayload('ig_highlight1');
            expect(other.utm_source).toBe('instagram');
            expect(other.utm_medium).toBe('social');
            expect(other.utm_campaign).toBe('highlight1');
        });
    });

    describe('Backwards compatibility (yt_*, legacy web_*, ref_*, sq_*, marathon)', () => {
        it('preserves yt_* compatibility', () => {
            const yt = parseBotStartPayload('yt_aging_steps_desc');
            expect(yt.kind).toBe('marketing');
            expect(yt.isMarketing).toBe(true);
            expect(yt.utm_source).toBe('youtube');
            expect(yt.utm_medium).toBeNull();
            expect(yt.utm_campaign).toBe('yt_aging_steps_desc');
        });

        it('preserves legacy web_protein and web_protein_<campaign>', () => {
            const bare = parseBotStartPayload('web_protein');
            expect(bare.kind).toBe('portal_bridge');
            expect(bare.viaPortal).toBe(true);
            expect(bare.portalEntry).toBe('protein');
            expect(bare.utm_source).toBe('web');
            expect(bare.utm_medium).toBe('portal');
            expect(bare.utm_campaign).toBe('protein');

            const legacy = parseBotStartPayload('web_protein_belok_40');
            expect(legacy.kind).toBe('portal_bridge');
            expect(legacy.viaPortal).toBe(true);
            expect(legacy.utm_source).toBe('web');
            expect(legacy.utm_campaign).toBe('belok_40');
        });

        it('handles referral, squad, marathon without turning them into marketing utm_source', () => {
            const ref = parseBotStartPayload('ref_user123');
            expect(ref.kind).toBe('referral');
            expect(ref.refId).toBe('user123');
            expect(ref.utm_source).toBeNull();
            expect(ref.isMarketing).toBe(false);

            const sq = parseBotStartPayload('sq_squad99');
            expect(sq.kind).toBe('squad');
            expect(sq.squadId).toBe('squad99');
            expect(sq.utm_source).toBeNull();

            const mar = parseBotStartPayload('marathon');
            expect(mar.kind).toBe('marathon');
            expect(mar.utm_source).toBeNull();
        });
    });

    describe('Portal -> Telegram deep link bridge (T10)', () => {
        it('encodes and decodes Instagram bio/profile through protein calculator without replacing instagram with web', () => {
            const param = buildPortalToBotStartParam('protein', {
                utm_source: 'instagram',
                utm_medium: 'bio',
                utm_campaign: 'profile',
            });
            expect(param).toBe('web_protein--ig--bio--profile');
            expect(param.startsWith('web_protein')).toBe(true);
            expect(param.length).toBeLessThanOrEqual(TELEGRAM_START_MAX_LENGTH);
            expect(param).toMatch(/^[A-Za-z0-9_-]+$/);

            const parsed = parseBotStartPayload(param);
            expect(parsed.kind).toBe('portal_bridge');
            expect(parsed.viaPortal).toBe(true);
            expect(parsed.portalEntry).toBe('protein');
            expect(parsed.utm_source).toBe('instagram');
            expect(parsed.utm_medium).toBe('bio');
            expect(parsed.utm_campaign).toBe('profile');
            expect(parsed.isMarketing).toBe(true);
        });

        it('enforces Telegram 64-char limit and allowed charset for very long/dirty campaigns', () => {
            const param = buildPortalToBotStartParam('protein', {
                utm_source: 'instagram',
                utm_medium: 'reels',
                utm_campaign: 'super_long_campaign_name_with_spaces and_symbols_1234567890_abcdefghijklmnopqrstuvwxyz',
            });
            expect(param.length).toBeLessThanOrEqual(64);
            expect(param).toMatch(/^[A-Za-z0-9_-]+$/);

            const parsed = parseBotStartPayload(param);
            expect(parsed.utm_source).toBe('instagram');
            expect(parsed.utm_medium).toBe('reels');
            expect(parsed.viaPortal).toBe(true);
        });

        it('builds clean portal URL without UTM', () => {
            expect(buildPortalToBotUrl('protein', null)).toBe('https://t.me/vireyou_bot?start=web_protein');
            expect(buildPortalToBotUrl('portal', {})).toBe('https://t.me/vireyou_bot?start=web_portal');
        });
    });

    describe('Unknown, empty, internal test & sensitive payload protection (T08, T09, T23)', () => {
        it('handles empty payload', () => {
            const empty = parseBotStartPayload(null);
            expect(empty.kind).toBe('empty');
            expect(empty.utm_source).toBeNull();
        });

        it('does NOT turn unknown or malformed payloads into utm_source', () => {
            const unknown = parseBotStartPayload('random_unknown_123');
            expect(unknown.kind).toBe('unknown');
            expect(unknown.isMarketing).toBe(false);
            expect(unknown.utm_source).toBeNull();
            expect(unknown.utm_campaign).toBeNull();

            const malformed = parseBotStartPayload('!!!@@@###');
            expect(malformed.utm_source).toBeNull();
        });

        it('flags internal test payloads (test_val, qa_*, dev_*) as internal_test and non-marketing', () => {
            const testVal = parseBotStartPayload('test_val');
            expect(testVal.kind).toBe('internal_test');
            expect(testVal.isInternalTest).toBe(true);
            expect(testVal.isMarketing).toBe(false);
            expect(testVal.utm_source).toBeNull();
        });

        it('redacts sensitive payloads: lt_<token>, link_<uuid>, raw email, base64 email, JWT/tokens', () => {
            const ltPayload = 'lt_0123456789abcdef0123456789abcdef';
            const ltParsed = parseBotStartPayload(ltPayload);
            expect(ltParsed.kind).toBe('link_token');
            expect(ltParsed.isSensitive).toBe(true);
            expect(ltParsed.safePayload).toBe('[redacted_link]');
            expect(ltParsed.linkToken).toBe(ltPayload);
            expect(ltParsed.utm_source).toBeNull();
            expect(isSensitiveValue(ltPayload)).toBe(true);

            const link = parseBotStartPayload('link_2fe15dcd-a2ad-416e-a7e3-efa7a81750b1');
            expect(link.kind).toBe('link');
            expect(link.isSensitive).toBe(true);
            expect(link.safePayload).toBe('[redacted_link]');
            expect(link.linkUserId).toBe('2fe15dcd-a2ad-416e-a7e3-efa7a81750b1');
            expect(link.utm_source).toBeNull();

            const b64Email = Buffer.from('secret.user@example.com').toString('base64');
            const parsedB64 = parseBotStartPayload(b64Email);
            expect(parsedB64.kind).toBe('email_legacy');
            expect(parsedB64.isSensitive).toBe(true);
            expect(parsedB64.safePayload).toBe('[redacted_email]');
            expect(parsedB64.legacyEmail).toBe('secret.user@example.com');
            expect(parsedB64.utm_source).toBeNull();

            const jwt = parseBotStartPayload('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc');
            expect(jwt.isSensitive).toBe(true);
            expect(jwt.safePayload).toBe('[redacted_token]');
            expect(jwt.utm_source).toBeNull();

            expect(isSensitiveValue('user@example.com')).toBe(true);
            expect(isSensitiveValue('token_abc123')).toBe(true);
            expect(normalizePortalUtm({ utm_source: 'user@example.com', utm_campaign: 'token_secret' })).toEqual({
                utm_source: null,
                utm_medium: null,
                utm_campaign: null,
                utm_content: null,
            });
        });

        it('does NOT misclassify ig_bio or yt_* as base64 email', () => {
            const ig = parseBotStartPayload('ig_bio');
            expect(ig.legacyEmail).toBeNull();
            expect(ig.isSensitive).toBe(false);
        });
    });

    describe('Signed internal traffic auth v2 (DEV-001 p. 7 security)', () => {
        it('generates and verifies timed activation token, rejects expired/forged tokens and unsigned "1"', async () => {
            const timed = await createTimedActivationToken(120);
            expect(timed?.token).toMatch(/^\d{10,12}\.[0-9a-f]{24}$/);
            expect(await verifyInternalActivationToken(timed?.token)).toBe(true);
            expect(await verifyInternalActivationToken('1')).toBe(false);
            expect(await verifyInternalActivationToken('forged_token')).toBe(false);

            const expired = await createTimedActivationToken(-10);
            expect(await verifyInternalActivationToken(expired?.token)).toBe(false);

            const signedCookie = await createSignedInternalCookieValue(3600);
            expect(signedCookie?.value).toMatch(/^v2\.\d{10,12}\.[0-9a-f]{32}$/);
            expect(await verifySignedInternalCookie(signedCookie?.value)).toBe(true);
            const inspected = await inspectSignedInternalCookie(signedCookie?.value);
            expect(inspected.valid).toBe(true);
            expect(inspected.expiresAt).toBeInstanceOf(Date);

            const expiredCookie = await createSignedInternalCookieValue(-10);
            expect(await verifySignedInternalCookie(expiredCookie?.value)).toBe(false);
            expect(await verifySignedInternalCookie('1')).toBe(false);
            expect(await verifySignedInternalCookie('v1.00000000000000000000000000000000')).toBe(false);

            const harness = await getServerTestHarnessToken();
            expect(await verifyServerTestHarnessToken(harness)).toBe(true);
            expect(await verifyServerTestHarnessToken('wrong')).toBe(false);
        });
    });

    describe('Non-destructive bot traffic classifier (DEV-001 p. 6)', () => {
        it('classifies real iPhone Instagram IAB user as human and sets is_in_app_browser=true', () => {
            const res = classifyPortalTraffic({
                userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/22G100 Instagram 454.1.0.41.71 (iPhone17,3; iOS 18_6; ru_RU; IABMV/1) Safari/604.1',
                referrer: 'https://l.instagram.com/',
                utmSource: 'instagram',
                webdriver: false,
            });
            expect(res.traffic_class).toBe('human');
            expect(res.is_in_app_browser).toBe(true);
        });

        it('does NOT give unconditional immunity to Instagram IAB UA when webdriver=true or desktop spoofed', () => {
            const webdriverIab = classifyPortalTraffic({
                userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Instagram 454.1.0',
                referrer: 'https://l.instagram.com/',
                utmSource: 'instagram',
                webdriver: true,
            });
            expect(webdriverIab.traffic_class).toBe('confirmed_bot');

            const desktopSpoofIab = classifyPortalTraffic({
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Instagram 330.0.0 Chrome/74.0.3729.131',
                referrer: 'https://m.facebook.com/',
                utmSource: 'instagram',
            });
            expect(desktopSpoofIab.traffic_class).toBe('suspected_bot');
            expect(desktopSpoofIab.bot_signals).toContain('desktop_spoofed_instagram_ua');
        });

        it('does NOT classify m.facebook.com + normal Safari alone as bot', () => {
            const res = classifyPortalTraffic({
                userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
                referrer: 'https://m.facebook.com/',
                utmSource: 'instagram',
            });
            expect(res.traffic_class).toBe('human');
        });

        it('classifies multi-signal m.facebook.com + anomalous Chrome/74 as suspected_bot', () => {
            const res = classifyPortalTraffic({
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/74.0.3729.131 Safari/537.36',
                referrer: 'https://www.facebook.com/',
                utmSource: 'instagram',
            });
            expect(res.traffic_class).toBe('suspected_bot');
            expect(res.bot_signals.length).toBeGreaterThanOrEqual(2);
        });

        it('classifies explicit Meta crawler or webdriver=true as confirmed_bot', () => {
            expect(classifyPortalTraffic({ userAgent: 'facebookexternalhit/1.1' }).traffic_class).toBe('confirmed_bot');
            expect(classifyPortalTraffic({ userAgent: 'Mozilla/5.0', webdriver: true }).traffic_class).toBe('confirmed_bot');
        });
    });
});

