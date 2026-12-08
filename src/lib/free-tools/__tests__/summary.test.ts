import { describe, it, expect } from 'vitest';
import { FATIGUE_RECOVERY_DEMO } from '../registry';
import { buildAnswerProfile, formatToolNumber } from '../summary';
import { scoreTool } from '../scoring';
import { buildDemoSeries, groupHistorySeries } from '../history';
import { buildDoctorReportModel } from '../report';
import { buildReminderIcs } from '../ics-builder';

describe('DEV-TOOLS-003.1 — Meaningful Results, 5x5 + 4x3 Scenario, Localization & .ics Reminders', () => {
  it('formats decimal separators for RU (4,11) and EN (4.11)', () => {
    expect(formatToolNumber(37 / 9, 2, 'ru')).toBe('4,11');
    expect(formatToolNumber(37 / 9, 2, 'en')).toBe('4.11');
    expect(formatToolNumber(37, 0, 'ru')).toBe('37');
  });

  it('handles 5 answers of 5 and 4 answers of 3 -> sum 37, mean 4,11 / 4.11, zero "и ещё N" and full consistency', () => {
    const ans = [5, 5, 5, 5, 5, 3, 3, 3, 3];
    const scored: any = scoreTool(FATIGUE_RECOVERY_DEMO, ans);
    expect(scored.ok).toBe(true);
    const sumMetric = scored.result.metrics.find((m: any) => m.key === 'sum');
    const meanMetric = scored.result.metrics.find((m: any) => m.key === 'mean');
    expect(sumMetric.value).toBe(37);
    expect(formatToolNumber(meanMetric.value, 2, 'ru')).toBe('4,11');
    expect(formatToolNumber(meanMetric.value, 2, 'en')).toBe('4.11');

    const profileRu = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, ans, 'ru');
    expect(profileRu.mostFrequent).toHaveLength(5);
    expect(profileRu.leastFrequent).toHaveLength(4);
    expect(profileRu.sortedItems).toHaveLength(9);
    expect(profileRu.narrative).not.toMatch(/и ещё/i);
    for (const item of profileRu.mostFrequent) {
      expect(profileRu.narrative).toContain(item.label);
    }

    const profileEn = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, ans, 'en');
    expect(profileEn.narrative).not.toMatch(/more/i);
    for (const item of profileEn.mostFrequent) {
      expect(profileEn.narrative).toContain(item.label);
    }
  });

  it('handles uniform answers (all 1, all 4, all 7) cleanly', () => {
    for (const v of [1, 4, 7]) {
      const p = buildAnswerProfile(FATIGUE_RECOVERY_DEMO, Array(9).fill(v), 'ru');
      expect(p.uniformValue).toBe(v);
      expect(p.mostFrequent).toHaveLength(9);
      expect(p.leastFrequent).toEqual([]);
      expect(p.narrative).toContain(`${v} из 7`);
    }
  });

  it('excludes fictional demo history and FSS-9 from DoctorReportModel and matches localized score', () => {
    const ans = [5, 5, 5, 5, 5, 3, 3, 3, 3];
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
    expect(model.metrics.find((m) => m.display === '4,11')).toBeTruthy();
    expect(JSON.stringify(model)).not.toMatch(/FSS-9|FSS/i);
  });

  it('generates a valid RFC 5545 .ics reminder with DST UTC conversion, VALARM, clean URL, and rejects past dates', () => {
    const now = new Date('2026-12-08T04:00:00Z');
    // Past date rejected
    expect(() =>
      buildReminderIcs({ dateStr: '2026-12-01', timeStr: '10:00', timeZone: 'Europe/Berlin', locale: 'ru' }, now)
    ).toThrow('PAST_REMINDER_DATE');

    // Winter (CET = UTC+1)
    const winter = buildReminderIcs(
      {
        dateStr: '2026-12-22',
        timeStr: '10:30',
        timeZone: 'Europe/Berlin',
        locale: 'ru',
        toolUrl: 'https://vireyou.com/ru/tools/fatigue?score=37',
      },
      now
    );
    expect(winter).toContain('BEGIN:VCALENDAR');
    expect(winter).toContain('BEGIN:VEVENT');
    expect(winter).toContain('DTSTART:20261222T093000Z');
    expect(winter).toContain('SUMMARY:VIReYou — повторное измерение');
    expect(winter).toContain('URL:https://vireyou.com/ru/tools/fatigue');
    expect(winter).toContain('BEGIN:VALARM');
    expect(winter).toContain('END:VCALENDAR');
    expect(winter).not.toContain('score=37');
    expect(winter).not.toMatch(/4,11|37|диагноз/i);

    // Summer (CEST = UTC+2)
    const summer = buildReminderIcs(
      {
        dateStr: '2027-07-15',
        timeStr: '10:30',
        timeZone: 'Europe/Berlin',
        locale: 'en',
        toolUrl: 'https://vireyou.com/en/tools/fatigue',
      },
      now
    );
    expect(summer).toContain('DTSTART:20270715T083000Z');
  });
});
