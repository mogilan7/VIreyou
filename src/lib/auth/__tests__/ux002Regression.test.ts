import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
    canAccessDiagnostic,
    isPremiumDiagnostic,
    PREMIUM_DIAGNOSTIC_SLUGS,
    FREE_DIAGNOSTIC_SLUGS,
} from '../subscriptionPolicy';
import { buildProteinSavePayload } from '../../nutrition/proteinSavePayload';
import { calcProteinShield } from '../../nutrition/proteinShield';

const ROOT = path.resolve(__dirname, '../../../..');

describe('UX-002 Complete Functional & Security Regression Suite', () => {
    it('UX-002.1: Protein Shield payload matches saved structure and RU/EN cabinet testNames include protein & water', () => {
        const input = {
            sex: 'female' as const,
            age: 35,
            weightKg: 65,
            heightCm: 170,
            activity: 'moderate' as const,
            goal: 'maintain' as const,
            kidneyDisease: 'no' as const,
            meals: 3,
        };
        const result = calcProteinShield(input);
        expect(result.status).toBe('ok');
        const payload = buildProteinSavePayload(input, result, 'г белка/сут');
        expect(payload).not.toBeNull();
        expect(payload!.testType).toBe('protein');
        expect(payload!.score).toBe(Math.round((result.gramsLow! + result.gramsHigh!) / 2));
        expect(payload!.interpretation).toBe(`${result.gramsLow}–${result.gramsHigh} г белка/сут`);

        const ru = JSON.parse(fs.readFileSync(path.join(ROOT, 'messages/ru.json'), 'utf8'));
        const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'messages/en.json'), 'utf8'));
        for (const key of ['protein', 'water', 'functional-bio-age', 'functional-reserve', 'energy', 'bio-age', 'systemic-bio-age']) {
            expect(ru.Dashboard.Results.testNames[key]).toBeTruthy();
            expect(en.Dashboard.Results.testNames[key]).toBeTruthy();
        }
    });

    it('UX-002.2: All 13 premium diagnostic routes have a Server Component PremiumRouteGate layout.tsx and 4 free routes remain ungated', () => {
        for (const slug of PREMIUM_DIAGNOSTIC_SLUGS) {
            const layoutPath = path.join(ROOT, `src/app/[locale]/diagnostics/${slug}/layout.tsx`);
            expect(fs.existsSync(layoutPath), `Missing layout.tsx for ${slug}`).toBe(true);
            const content = fs.readFileSync(layoutPath, 'utf8');
            expect(content).toContain('PremiumRouteGate');
            expect(content).toContain(`slug="${slug}"`);
        }

        for (const slug of FREE_DIAGNOSTIC_SLUGS) {
            const layoutPath = path.join(ROOT, `src/app/[locale]/diagnostics/${slug}/layout.tsx`);
            if (fs.existsSync(layoutPath)) {
                expect(fs.readFileSync(layoutPath, 'utf8')).not.toContain('PremiumRouteGate');
            }
        }
    });

    it('UX-002.2: Pricing RU/EN preserves exact prices while clearly marking AI Assistant as Closed Beta', () => {
        const ru = JSON.parse(fs.readFileSync(path.join(ROOT, 'messages/ru.json'), 'utf8'));
        const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'messages/en.json'), 'utf8'));

        expect(ru.Pricing.assistantStandardPrice).toBe('495 ₽');
        expect(ru.Pricing.assistantProPrice).toBe('745 ₽');
        expect(ru.Pricing.essentialPrice).toBe('5 000 ₽');
        expect(ru.Pricing.premiumPrice).toBe('7 000 ₽');
        expect(en.Pricing.assistantStandardPrice).toBe('$7');
        expect(en.Pricing.assistantProPrice).toBe('$15');
        expect(en.Pricing.essentialPrice).toBe('$70');
        expect(en.Pricing.premiumPrice).toBe('$150');

        expect(ru.Pricing.f1.toLowerCase()).toContain('закрытая бета');
        expect(en.Pricing.f1.toLowerCase()).toContain('closed beta');
        expect(ru.Diagnostics.lockDesc).toContain('13');
        expect(en.Diagnostics.lockDesc).toContain('13');
    });

    it('UX-002.3: Zero dead 404 internal links in PublicNavbar, Sidebar, BottomNav, and PublicFooter', () => {
        const navFiles = [
            'src/components/layout/PublicNavbar.tsx',
            'src/components/dashboard/Sidebar.tsx',
            'src/components/dashboard/BottomNav.tsx',
            'src/components/layout/PublicFooter.tsx',
        ];
        const deadPatterns = [
            '/cabinet/consultations',
            '/specialist/schedule',
            '/specialist/analytics',
            '/specialist/settings',
        ];

        for (const rel of navFiles) {
            const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
            for (const dead of deadPatterns) {
                expect(src.includes(dead), `Dead link ${dead} found in ${rel}`).toBe(false);
            }
            // Every static href="/..." in nav files (excluding /#anchors) must map to an existing page.tsx
            const matches = [...src.matchAll(/href:\s*"(\/[^"#?]+)"/g), ...src.matchAll(/href="(\/[^"#?]+)"/g)];
            for (const m of matches) {
                const route = m[1];
                if (route === '/') continue;
                const pagePath = path.join(ROOT, `src/app/[locale]${route}/page.tsx`);
                expect(fs.existsSync(pagePath), `Nav link ${route} in ${rel} does not map to ${pagePath}`).toBe(true);
            }
        }
    });

    it('UX-002.4: Zero legacy "VI antiage" or "AETERNA" user-facing brand strings in layout, footer, and cabinet results', () => {
        const filesToCheck = [
            'src/app/[locale]/layout.tsx',
            'src/components/layout/PublicFooter.tsx',
            'src/app/[locale]/cabinet/results/page.tsx',
            'src/app/[locale]/diagnostics/protein/layout.tsx',
            'src/components/dashboard/UpgradeModal.tsx',
            'messages/en.json',
        ];
        for (const rel of filesToCheck) {
            const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
            expect(src).not.toMatch(/VI antiage/i);
            expect(src).not.toContain('AETERNA HEALTH PLATFORM');
            expect(src).not.toContain('VIReyou');
        }
    });

    it('SEC-001 Regression: All 7 deleted debug/test routes remain absent from codebase', () => {
        const deleted = [
            'src/app/[locale]/diagnostics/debug-grant/page.tsx',
            'src/app/api/auth/test-telegram/route.ts',
            'src/app/api/debug-profiles/route.ts',
            'src/app/api/debug-env/route.ts',
            'src/app/api/check-db/route.ts',
            'src/app/api/test-models/route.ts',
            'src/app/api/payments/test-error/route.ts',
        ];
        for (const rel of deleted) {
            expect(fs.existsSync(path.join(ROOT, rel)), `Deleted route reappeared: ${rel}`).toBe(false);
        }
    });
});
