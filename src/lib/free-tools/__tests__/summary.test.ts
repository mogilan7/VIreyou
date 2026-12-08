import { describe, it, expect } from 'vitest';
import { FATIGUE_RECOVERY_DEMO } from '../registry';
import { buildAnswerProfile } from '../summary';
import { scoreTool } from '../scoring';
import { buildDemoSeries, groupHistorySeries } from '../history';
import { buildDoctorReportModel } from '../report';

describe('DEV-TOOLS-003 — Author Questionnaire, Deterministic Summary & Report Rules', () => {
  it('uses author demonstration ID/version and never labels itself FSS-9', () => {
    expect(FATIGUE_RECOVERY_DEMO.toolId).toBe('fatigue-recovery-demo');
    expect(FATIGUE_RECOVERY_DEMO.instrumentVersion).toBe('author-demo-v1');
    for (const loc of ['ru', 'en'] as const) {
      const ad = FATIGUE_RECOVERY_DEMO.adaptations[loc];
      expect(ad.title).not.toMatch(/FSS/i);
      expect(ad.description).not.toMatch(/FSS/i);
      expect(ad.licenseReference).not.toMatch(/FSS/i);
      expect(ad.items).toHaveLength(9);
    }
  });

  it('summarizes mixed answers deterministically with ties and extremes', () => {
    // [1, 2, 3, 4, 5, 6, 7, 1, 2] -> max 7 at index 6, min 1 at indices 0 and 7
    const profileRu = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, [1, 2, 3, 4, 5, 6, 7, 1, 2], 'ru');
    expect(profileRu.maxScore).toBe(7);
    expect(profileRu.minScore).toBe(1);
    expect(profileRu.uniformValue).toBeNull();
    expect(profileRu.mostFrequent.map((i) => i.index)).toEqual([6]);
    expect(profileRu.leastFrequent.map((i) => i.index)).toEqual([0, 7]);
    expect(profileRu.distribution).toEqual({ lowFrequency: 4, moderateFrequency: 3, highFrequency: 2 });
    expect(profileRu.narrative).toContain('7 из 7');
    expect(profileRu.narrative).toContain('1 из 7');

    const profileEn = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, [1, 2, 3, 4, 5, 6, 7, 1, 2], 'en');
    expect(profileEn.narrative).toContain('7 of 7');
    expect(profileEn.narrative).toContain('1 of 7');
  });

  it('handles uniform answers (all 1, all 4, all 7) without false contrast', () => {
    for (const v of [1, 4, 7]) {
      const p = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, Array(9).fill(v), 'ru');
      expect(p.uniformValue).toBe(v);
      expect(p.mostFrequent).toHaveLength(9);
      expect(p.leastFrequent).toEqual([]);
      expect(p.narrative).toContain(`${v} из 7`);
    }
  });

  it('excludes fictional demo history and FSS-9 from DoctorReportModel', () => {
    const ans = [1, 2, 3, 4, 5, 6, 7, 1, 2];
    const scored: any = scoreTool(FATIGUE_RECOVERY_DEMO, ans);
    const profile = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, ans, 'ru');
    const demoSeries = groupHistorySeries(buildDemoSeries('ru'))[0];

    const model = buildDoctorReportModel({
      def: FATIGUE_RECOVERY_DEMO,
      result: scored.result,
      locale: 'ru',
      series: demoSeries,
      isDemoHistory: true,
      answerProfile: profile,
      includePersonalConsent: false,
    });

    expect(model.delta).toBeNull();
    expect(model.historyPoints).toEqual([]);
    expect(model.answerProfile?.narrative).toBe(profile.narrative);
    expect(model.recallPeriod).toBe('Последние 7 дней');
    expect(model.completenessLabel).toBe('9 из 9 вопросов (100%)');
    expect(JSON.stringify(model)).not.toMatch(/FSS-9|FSS/i);
  });
});
