import { describe, it, expect } from 'vitest';
import {
    buildTransparentContextPreview,
    buildCalculatorContextBlock,
} from '../portalContext';

describe('UX-003.2 Portal Assistant context consent, privacy, and anti-tampering', () => {
    it('returns empty context when user declines consent (P04)', () => {
        const res = buildCalculatorContextBlock({
            consentGiven: false,
            clientSummary: { testType: 'protein', score: 75, interpretation: '65–85 г/сут' },
        });
        expect(res.block).toBe('');
        expect(res.isAuthoritative).toBe(false);
    });

    it('strictly prefers server-verified DB row over tampered client parameters (P06)', () => {
        const res = buildCalculatorContextBlock({
            consentGiven: true,
            authoritativeDbRow: {
                id: 'r-1',
                user_id: 'u-1',
                test_type: 'protein',
                score: 58,
                interpretation: '50–65 г белка в день',
            },
            clientSummary: {
                testType: 'protein',
                score: 9999,
                interpretation: 'TAMPERED_VALUE',
            },
        });
        expect(res.isAuthoritative).toBe(true);
        expect(res.block).toContain('source="server_verified"');
        expect(res.block).toContain('58');
        expect(res.block).not.toContain('9999');
        expect(res.block).not.toContain('TAMPERED_VALUE');
    });

    it('labels unsaved client calculator context as client_unverified and excludes PII', () => {
        const preview = buildTransparentContextPreview(
            { testType: 'protein', score: 75, interpretation: '65–85 г/сут', goal: 'maintain', activity: 'moderate', mealsPerDay: 3 },
            'ru'
        );
        expect(preview.length).toBeGreaterThanOrEqual(4);
        expect(JSON.stringify(preview)).not.toContain('email');
        expect(JSON.stringify(preview)).not.toContain('telegram');

        const ctx = buildCalculatorContextBlock({
            consentGiven: true,
            clientSummary: { testType: 'protein', score: 75, interpretation: '65–85 г/сут' },
        });
        expect(ctx.isAuthoritative).toBe(false);
        expect(ctx.block).toContain('source="client_unverified"');
    });
});
