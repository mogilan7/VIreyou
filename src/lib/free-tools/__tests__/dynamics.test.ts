import { describe, expect, it } from 'vitest';
import { analyzeSeriesDynamics, getScoreDirection } from '../dynamics';
import { groupHistorySeries } from '../history';
import { evaluatePreventiveContext } from '../preventive';
import { createApprovedFss9Definition, FATIGUE_RECOVERY_DEMO, FSS9_VALIDATED_CONTRACT } from '../registry';
import { evaluatePublicationGate } from '../publication-gate';
import { buildAnswerProfile } from '../summary';
import type { FreeToolDefinition, SavedToolResultSummary } from '../types';

function makePoint(id: string, sum: number, createdAt: string): SavedToolResultSummary {
  return {
    id,
    toolId: FATIGUE_RECOVERY_DEMO.toolId,
    createdAt,
    instrumentVersion: FATIGUE_RECOVERY_DEMO.instrumentVersion,
    languageVersion: 'ru-author-demo-1',
    locale: 'ru',
    isSynthetic: true,
    metrics: [
      { key: 'sum', value: sum, display: String(sum) },
      { key: 'mean', value: sum / 9, display: (sum / 9).toFixed(2) },
    ],
  };
}

describe('DEV-TOOLS-004.3 — Meaningful Health Dynamics (R01–R08)', () => {
  it('R01: registry defines lower_is_better and axis labels for fatigue instruments without activating FSS-9', () => {
    expect(getScoreDirection(FATIGUE_RECOVERY_DEMO)).toBe('lower_is_better');
    expect(getScoreDirection(FSS9_VALIDATED_CONTRACT)).toBe('lower_is_better');
    expect(FATIGUE_RECOVERY_DEMO.scoring.scaleAxisLabels?.high.ru).toBe('Более выраженная усталость');
    expect(FATIGUE_RECOVERY_DEMO.scoring.scaleAxisLabels?.low.ru).toBe('Менее выраженная усталость');
    expect(FSS9_VALIDATED_CONTRACT.release.publicationApprovalStatus).toBe('NOT_AUTHORIZED');
  });

  it('R03/R08: 38 -> 29 produces favorable lower-fatigue text in RU and EN', () => {
    const items = [
      makePoint('p1', 38, '2026-11-01T10:00:00Z'),
      makePoint('p2', 29, '2026-11-15T10:00:00Z'),
    ];
    const [series] = groupHistorySeries(items);

    const ru = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'ru', { timeZone: 'UTC' });
    expect(ru.scenario).toBe('decreased');
    expect(ru.tone).toBe('favorable');
    expect(ru.headline).toBe('Меньшая выраженность усталости по самооценке');
    expect(ru.narrative).toBe(
      'Ваш балл снизился на 9 по сравнению с предыдущей оценкой. По вашим ответам усталость была менее выраженной.'
    );
    expect(ru.deltaFromPrevious).toBe(-9);
    expect(ru.deltaFromPreviousDisplay).toBe('−9');
    expect(ru.deltaFromFirstDisplay).toBe('−9');
    expect(ru.isShortInterval).toBe(false);

    const en = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'en', { timeZone: 'UTC' });
    expect(en.scenario).toBe('decreased');
    expect(en.tone).toBe('favorable');
    expect(en.headline).toBe('Lower self-reported fatigue');
    expect(en.narrative).toBe(
      'Your score decreased by 9 compared with your previous assessment. Your responses indicate less fatigue.'
    );
  });

  it('R08: 29 -> 38 produces unfavorable higher-fatigue text', () => {
    const [series] = groupHistorySeries([
      makePoint('p1', 29, '2026-11-01T10:00:00Z'),
      makePoint('p2', 38, '2026-11-15T10:00:00Z'),
    ]);
    const res = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'ru', { timeZone: 'UTC' });
    expect(res.scenario).toBe('increased');
    expect(res.tone).toBe('unfavorable');
    expect(res.headline).toBe('Более выраженная усталость по самооценке');
    expect(res.narrative).toBe(
      'Ваш балл повысился на 9. По вашим ответам усталость была более выраженной.'
    );
    expect(res.deltaFromPreviousDisplay).toBe('+9');
  });

  it('R08: 38 -> 38 produces unchanged neutral result', () => {
    const [series] = groupHistorySeries([
      makePoint('p1', 38, '2026-11-01T10:00:00Z'),
      makePoint('p2', 38, '2026-11-15T10:00:00Z'),
    ]);
    const res = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'ru', { timeZone: 'UTC' });
    expect(res.scenario).toBe('unchanged');
    expect(res.tone).toBe('neutral');
    expect(res.deltaFromPrevious).toBe(0);
    expect(res.deltaFromPreviousDisplay).toBe('0');
  });

  it('R08: 38 -> 29 -> 35 detects mixed trajectory and reports both overall and recent deltas', () => {
    const [series] = groupHistorySeries([
      makePoint('p1', 38, '2026-11-01T10:00:00Z'),
      makePoint('p2', 29, '2026-11-10T10:00:00Z'),
      makePoint('p3', 35, '2026-11-25T10:00:00Z'),
    ]);
    const res = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'ru', { timeZone: 'UTC' });
    expect(res.scenario).toBe('increased');
    expect(res.isMixed).toBe(true);
    expect(res.tone).toBe('neutral'); // HISTORY-R02: mixed trajectory is always neutral
    expect(res.deltaFromFirstDisplay).toBe('−3');
    expect(res.deltaFromPreviousDisplay).toBe('+6');
    expect(res.mixedNote).toBe(
      'В истории оценок есть как повышения, так и снижения балла. Однозначное направление изменений не установлено.'
    );
  });

  it('R08: single measurement and empty history', () => {
    const empty = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, undefined, 'ru', { timeZone: 'UTC' });
    expect(empty.scenario).toBe('empty');
    expect(empty.pointCount).toBe(0);

    const [singleSeries] = groupHistorySeries([makePoint('p1', 38, '2026-11-01T10:00:00Z')]);
    const single = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, singleSeries, 'ru', { timeZone: 'UTC' });
    expect(single.scenario).toBe('single');
    expect(single.firstDisplay).toBe('38');
    expect(single.latestDisplay).toBe('38');
    expect(single.deltaFromPreviousDisplay).toBeNull();
  });

  it('R02/R04/R08: same date with different times shows time on axis and short-interval caution', () => {
    const [series] = groupHistorySeries([
      makePoint('p1', 38, '2026-12-08T09:15:00Z'),
      makePoint('p2', 29, '2026-12-08T18:45:00Z'),
    ]);
    const res = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'ru', { timeZone: 'UTC' });
    expect(res.hasSameDayPoints).toBe(true);
    expect(res.isShortInterval).toBe(true);
    expect(res.shortIntervalNote).toBe(
      'Между оценками прошло менее семи дней, поэтому периоды оценки перекрываются.'
    );
    expect(res.points[0].axisLabel).toContain('09:15');
    expect(res.points[1].axisLabel).toContain('18:45');
  });

  it('R02/R08: uneven intervals preserve proportional timestamp spacing on X axis', () => {
    const [series] = groupHistorySeries([
      makePoint('p1', 38, '2026-11-01T10:00:00Z'),
      makePoint('p2', 35, '2026-11-02T10:00:00Z'),
      makePoint('p3', 29, '2026-12-01T10:00:00Z'),
    ]);
    const res = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, series, 'en', { timeZone: 'UTC' });
    const gap1 = res.points[1].timestamp - res.points[0].timestamp;
    const gap2 = res.points[2].timestamp - res.points[1].timestamp;
    expect(gap2).toBeGreaterThan(gap1 * 20);
  });

  it('R08: deleting first or last point recalculates series dynamics accurately', () => {
    const all = [
      makePoint('p1', 38, '2026-11-01T10:00:00Z'),
      makePoint('p2', 29, '2026-11-10T10:00:00Z'),
      makePoint('p3', 35, '2026-11-25T10:00:00Z'),
    ];

    const [withoutFirst] = groupHistorySeries(all.slice(1));
    const resNoFirst = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, withoutFirst, 'ru', { timeZone: 'UTC' });
    expect(resNoFirst.scenario).toBe('increased');
    expect(resNoFirst.firstValue).toBe(29);
    expect(resNoFirst.latestValue).toBe(35);
    expect(resNoFirst.deltaFromFirstDisplay).toBe('+6');

    const [withoutLast] = groupHistorySeries(all.slice(0, 2));
    const resNoLast = analyzeSeriesDynamics(FATIGUE_RECOVERY_DEMO, withoutLast, 'ru', { timeZone: 'UTC' });
    expect(resNoLast.scenario).toBe('decreased');
    expect(resNoLast.firstValue).toBe(38);
    expect(resNoLast.latestValue).toBe(29);
    expect(resNoLast.deltaFromFirstDisplay).toBe('−9');
  });

  it('R01/R08: supports higher_is_better and neutral directions', () => {
    const higherTool: FreeToolDefinition = {
      ...FATIGUE_RECOVERY_DEMO,
      category: 'cognition',
      scoring: {
        ...FATIGUE_RECOVERY_DEMO.scoring,
        scoreDirection: 'higher_is_better',
      },
    };
    const [incSeries] = groupHistorySeries([
      makePoint('p1', 29, '2026-11-01T10:00:00Z'),
      makePoint('p2', 38, '2026-11-15T10:00:00Z'),
    ]);
    const higherRes = analyzeSeriesDynamics(higherTool, incSeries, 'ru', { timeZone: 'UTC' });
    expect(higherRes.tone).toBe('favorable');

    const neutralTool: FreeToolDefinition = {
      ...FATIGUE_RECOVERY_DEMO,
      scoring: {
        ...FATIGUE_RECOVERY_DEMO.scoring,
        scoreDirection: 'neutral',
      },
    };
    const neutralRes = analyzeSeriesDynamics(neutralTool, incSeries, 'ru', { timeZone: 'UTC' });
    expect(neutralRes.tone).toBe('neutral');
  });

  it('R06 / 004.8: preventive context supports skipping, delayed post-exertional safeguard, and never concludes absence of medical problems', () => {
    const skipped = evaluatePreventiveContext({}, 'ru');
    expect(skipped.answeredCount).toBe(0);
    expect(skipped.suggestDoctorConsult).toBe(false);
    expect(skipped.hasDelayedExertionWorsening).toBe(false);

    const lowRiskInput = evaluatePreventiveContext(
      {
        duration: 'under_2w',
        recovery: 'usually',
        exertion: 'tolerable',
        limitation: 'none',
      },
      'ru'
    );
    expect(lowRiskInput.suggestDoctorConsult).toBe(false);
    expect(lowRiskInput.factualHighlights).toHaveLength(4);
    expect(lowRiskInput.summaryText).toContain('не исключают медицинских причин');
    expect(lowRiskInput.summaryText).toContain('независимо от балла');

    const delayedExertionRu = evaluatePreventiveContext(
      {
        duration: 'over_3m',
        recovery: 'rarely',
        exertion: 'delayed_worsening',
        limitation: 'significant',
      },
      'ru'
    );
    expect(delayedExertionRu.suggestDoctorConsult).toBe(true);
    expect(delayedExertionRu.hasDelayedExertionWorsening).toBe(true);
    expect(delayedExertionRu.summaryText).toContain('Не пытайтесь преодолевать это состояние увеличением физической нагрузки');

    const delayedExertionEn = evaluatePreventiveContext(
      {
        duration: 'over_3m',
        recovery: 'rarely',
        exertion: 'delayed_worsening',
        limitation: 'significant',
      },
      'en'
    );
    expect(delayedExertionEn.suggestDoctorConsult).toBe(true);
    expect(delayedExertionEn.hasDelayedExertionWorsening).toBe(true);
    expect(delayedExertionEn.summaryText).toContain('Do not try to push through this by increasing physical activity');
    expect(delayedExertionEn.summaryText).toContain('Regardless of the numeric score');
  });

  it('FSS-R01: createApprovedFss9Definition wires approved RU/EN texts, bands, nextSteps, and agreement summary without touching locked contract', () => {
    const approved = createApprovedFss9Definition({
      ruItems: Array.from({ length: 9 }, (_, i) => `Утверждение ${i + 1}`),
      enItems: Array.from({ length: 9 }, (_, i) => `Statement ${i + 1}`),
      licenseReference: 'MAPI-APPROVED-2026',
      ruLanguageVersion: 'ru-fss9-approved-v1',
      enLanguageVersion: 'en-fss9-approved-v1',
      ruRecallPeriod: 'Последние 7 дней',
      enRecallPeriod: 'Past 7 days',
      interpretationBands: [
        {
          id: 'low',
          metricKey: 'sum',
          min: 9,
          max: 35,
          label: { ru: 'Ниже порога 36', en: 'Below 36' },
          summary: { ru: 'Суммарный балл ниже 36.', en: 'Total score below 36.' },
        },
      ],
      nextStepsItems: [
        {
          id: 'ns-1',
          audience: 'doctor',
          text: { ru: 'Обсудить результат с врачом.', en: 'Discuss result with your doctor.' },
        },
      ],
      retestIntervalDays: 14,
    });

    expect(evaluatePublicationGate({ def: approved, locale: 'ru', userId: 'u1' }).allowed).toBe(true);
    expect(evaluatePublicationGate({ def: FSS9_VALIDATED_CONTRACT, locale: 'ru', userId: 'u1' }).allowed).toBe(false);
    expect(approved.nextSteps?.approvalStatus).toBe('APPROVED');
    expect(approved.interpretation.bands).toHaveLength(1);

    const profile = buildAnswerProfile(approved, [2, 2, 5, 5, 5, 5, 5, 5, 5], 'ru');
    expect(profile.narrative).toContain('наибольшее согласие');
    expect(profile.narrative).not.toContain('чаще всего');
  });
});

