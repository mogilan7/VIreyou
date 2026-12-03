import { describe, it, expect } from 'vitest';
import {
    evaluateSubscriptionAccess,
    canAccessDiagnostic,
    isPremiumDiagnostic,
    getSidebarPlanLabel,
    FREE_DIAGNOSTIC_SLUGS,
    PREMIUM_DIAGNOSTIC_SLUGS,
} from '../subscriptionPolicy';

const NOW = new Date('2026-12-02T12:00:00Z');

describe('UX-002.2 Centralized Subscription & Paywall Access Control', () => {
    it('classifies all 4 free diagnostics and 13 premium diagnostics (+ RU-AUDIT alias) accurately', () => {
        expect(FREE_DIAGNOSTIC_SLUGS.size).toBe(4);
        expect(PREMIUM_DIAGNOSTIC_SLUGS.size).toBe(13);

        for (const freeSlug of ['energy', 'protein', 'bio-age', 'water']) {
            expect(isPremiumDiagnostic(freeSlug)).toBe(false);
        }
        for (const premSlug of [
            'score', 'mini-cog', 'circadian', 'insomnia', 'alcohol', 'RU-AUDIT',
            'nicotine', 'sarc-f', 'systemic-bio-age', 'greene-scale', 'ipss',
            'mief-5', 'functional-bio-age', 'functional-reserve',
        ]) {
            expect(isPremiumDiagnostic(premSlug)).toBe(true);
        }
    });

    it('denies premium diagnostics to guests while allowing free diagnostics', () => {
        const prem = canAccessDiagnostic(null, 'systemic-bio-age', [], NOW);
        expect(prem.authenticated).toBe(false);
        expect(prem.tier).toBe('guest');
        expect(prem.hasPremiumAccess).toBe(false);
        expect(prem.hasTestAccess).toBe(false);

        const free = canAccessDiagnostic(null, 'protein', [], NOW);
        expect(free.hasTestAccess).toBe(true);
    });

    it('denies premium diagnostics to FREE user whose 3-day trial has passed', () => {
        const freeUser = {
            id: 'u-free',
            role: 'client',
            subscription_expires_at: null,
            created_at: new Date('2026-11-01T12:00:00Z'),
        };
        const res = canAccessDiagnostic(freeUser, 'circadian', [], NOW);
        expect(res.authenticated).toBe(true);
        expect(res.tier).toBe('free');
        expect(res.hasPremiumAccess).toBe(false);
        expect(res.hasTestAccess).toBe(false);

        // Free calculators remain allowed
        expect(canAccessDiagnostic(freeUser, 'protein', [], NOW).hasTestAccess).toBe(true);
    });

    it('allows active 3-day onboarding trial for newly registered users without prior subscription', () => {
        const trialUser = {
            id: 'u-trial',
            role: 'client',
            subscription_expires_at: null,
            created_at: new Date('2026-12-01T12:00:00Z'), // 1 day ago
        };
        const res = canAccessDiagnostic(trialUser, 'insomnia', [], NOW);
        expect(res.tier).toBe('trial');
        expect(res.hasPremiumAccess).toBe(true);
        expect(res.hasTestAccess).toBe(true);
    });

    it('allows active PRO / Standard subscribers and preserves their access', () => {
        const proUser = {
            id: 'u-pro',
            role: 'client',
            subscription_expires_at: new Date('2026-12-31T23:59:59Z'),
            created_at: new Date('2026-07-01T00:00:00Z'),
        };
        const res = canAccessDiagnostic(proUser, 'RU-AUDIT', [], NOW);
        expect(res.tier).toBe('pro');
        expect(res.hasPremiumAccess).toBe(true);
        expect(res.hasTestAccess).toBe(true);
    });

    it('denies EXPIRED subscribers even if account was created recently', () => {
        const expiredUser = {
            id: 'u-expired',
            role: 'client',
            subscription_expires_at: new Date('2026-12-01T23:59:59Z'), // expired yesterday
            created_at: new Date('2026-12-01T10:00:00Z'),
        };
        const res = canAccessDiagnostic(expiredUser, 'score', [], NOW);
        expect(res.tier).toBe('expired');
        expect(res.hasPremiumAccess).toBe(false);
        expect(res.hasTestAccess).toBe(false);
    });

    it('grants access to admin, employee, and specialist roles regardless of subscription', () => {
        for (const role of ['admin', 'employee', 'specialist']) {
            const u = { id: `u-${role}`, role, subscription_expires_at: null, created_at: new Date('2026-01-01T00:00:00Z') };
            const res = evaluateSubscriptionAccess(u, NOW);
            expect(res.hasPremiumAccess).toBe(true);
            expect(canAccessDiagnostic(u, 'mief-5', [], NOW).hasTestAccess).toBe(true);
        }
    });

    it('respects explicit specialist AccessPermission for an individual test', () => {
        const freeUser = {
            id: 'u-free-granted',
            role: 'client',
            subscription_expires_at: null,
            created_at: new Date('2026-10-01T00:00:00Z'),
        };
        expect(canAccessDiagnostic(freeUser, 'alcohol', ['RU-AUDIT'], NOW).hasTestAccess).toBe(true);
        expect(canAccessDiagnostic(freeUser, 'insomnia', ['RU-AUDIT'], NOW).hasTestAccess).toBe(false);
    });

    it('formats accurate localized Sidebar plan labels for every tier and role (RU & EN)', () => {
        expect(getSidebarPlanLabel('free', 'ru')).toBe('Бесплатный план');
        expect(getSidebarPlanLabel('free', 'en')).toBe('Free Plan');
        expect(getSidebarPlanLabel('trial', 'ru')).toBe('Пробный период');
        expect(getSidebarPlanLabel('trial', 'en')).toBe('Trial Period');
        expect(getSidebarPlanLabel('pro', 'ru')).toBe('Премиум план');
        expect(getSidebarPlanLabel('pro', 'en')).toBe('Premium Plan');
        expect(getSidebarPlanLabel('expired', 'ru')).toBe('Подписка истекла');
        expect(getSidebarPlanLabel('expired', 'en')).toBe('Subscription Expired');
        expect(getSidebarPlanLabel('admin', 'ru', 'admin')).toBe('Администратор');
        expect(getSidebarPlanLabel('admin', 'en', 'admin')).toBe('Admin');
        expect(getSidebarPlanLabel('admin', 'ru', 'employee')).toBe('Сотрудник');
        expect(getSidebarPlanLabel('admin', 'en', 'employee')).toBe('Staff');
        expect(getSidebarPlanLabel('specialist', 'ru', 'specialist')).toBe('Специалист');
        expect(getSidebarPlanLabel('specialist', 'en', 'specialist')).toBe('Specialist');
    });
});
