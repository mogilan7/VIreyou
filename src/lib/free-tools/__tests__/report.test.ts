import { describe, it, expect } from 'vitest';
import { FSS9_SYNTHETIC } from '../registry';
import { scoreTool } from '../scoring';
import { buildDemoSeries, groupHistorySeries } from '../history';
import {
  buildDoctorReportModel,
  computeAbsoluteDelta,
  resolveNextSteps,
  resolveScientificInterpretation,
} from '../report';
import { buildPdfFromJpegPages } from '../pdf-builder';
import type { FreeToolDefinition } from '../types';

describe('DEV-TOOLS-002 — Scientific Results, Delta, Privacy & Local PDF Builder', () => {
  it('NEVER applies clinical interpretation or next-steps to synthetic tools (even if bands exist)', () => {
    const forgedSynthetic: FreeToolDefinition = {
      ...FSS9_SYNTHETIC,
      isSynthetic: true,
      interpretation: {
        policy: 'approved',
        approvalStatus: 'APPROVED',
        contractVersion: 'forged-v1',
        bands: [{ id: 'high', metricKey: 'mean', min: 1, max: 7, label: { ru: 'X', en: 'X' }, summary: { ru: 'Y', en: 'Y' } }],
      },
      nextSteps: {
        approvalStatus: 'APPROVED',
        retestIntervalDays: 14,
        items: [{ id: 's1', audience: 'user', text: { ru: 'Step', en: 'Step' } }],
      },
    };
    const scored: any = scoreTool(forgedSynthetic, [1, 2, 3, 4, 5, 6, 7, 1, 2]);
    expect(scored.ok).toBe(true);

    const interp = resolveScientificInterpretation(forgedSynthetic, scored.result, 'ru');
    expect(interp.approved).toBe(false);
    if (!interp.approved) expect(interp.reason).toBe('SYNTHETIC_TOOL');

    const steps = resolveNextSteps(forgedSynthetic, 'en');
    expect(steps.approved).toBe(false);
    expect(steps.retestIntervalDays).toBeNull();
    expect(steps.items).toEqual([]);
  });

  it('applies approved scientific contract deterministically for non-synthetic tools', () => {
    const approvedTool: FreeToolDefinition = {
      ...FSS9_SYNTHETIC,
      toolId: 'approved-scale',
      isSynthetic: false,
      interpretation: {
        policy: 'approved',
        approvalStatus: 'APPROVED',
        contractVersion: 'v1.0',
        bands: [
          {
            id: 'low',
            metricKey: 'sum',
            min: 9,
            max: 35,
            label: { ru: 'Низкий уровень', en: 'Low level' },
            summary: { ru: 'Описание', en: 'Summary' },
          },
        ],
      },
      nextSteps: {
        approvalStatus: 'APPROVED',
        retestIntervalDays: 30,
        items: [{ id: 'n1', audience: 'doctor', text: { ru: 'Обсудить с врачом', en: 'Discuss with doctor' } }],
      },
    };
    const scored: any = scoreTool(approvedTool, [1, 2, 3, 4, 5, 6, 7, 1, 2]); // sum = 31
    const interp = resolveScientificInterpretation(approvedTool, scored.result, 'ru');
    expect(interp).toMatchObject({ approved: true, bandId: 'low', contractVersion: 'v1.0' });

    const steps = resolveNextSteps(approvedTool, 'en');
    expect(steps).toMatchObject({ approved: true, retestIntervalDays: 30 });
    expect(steps.items).toHaveLength(1);
  });

  it('computes exact intra-series absolute delta with non-clinical disclaimer', () => {
    const demoSeries = groupHistorySeries(buildDemoSeries('ru'))[0];
    // sums: [31, 27, 36, 22, 18]
    const delta = computeAbsoluteDelta(demoSeries, 'sum', 0, 'ru')!;
    expect(delta.latestValue).toBe(18);
    expect(delta.previousValue).toBe(22);
    expect(delta.firstValue).toBe(31);
    expect(delta.deltaFromPrevious).toBe(-4);
    expect(delta.deltaFromFirst).toBe(-13);
    expect(delta.disclaimer).toContain('не является клинической оценкой');
  });

  it('excludes participant label & observations from DoctorReportModel unless explicit consent is given', () => {
    const scored: any = scoreTool(FSS9_SYNTHETIC, [1, 2, 3, 4, 5, 6, 7, 1, 2]);
    const series = groupHistorySeries(buildDemoSeries('ru'))[0];

    const noConsent = buildDoctorReportModel({
      def: FSS9_SYNTHETIC,
      result: scored.result,
      locale: 'ru',
      series,
      isDemoHistory: true,
      includePersonalConsent: false,
      participantLabel: 'Secret Name',
      userObservations: 'Private symptom note',
    });
    expect(noConsent.participantLabel).toBeNull();
    expect(noConsent.userObservations).toBeNull();

    const withConsent = buildDoctorReportModel({
      def: FSS9_SYNTHETIC,
      result: scored.result,
      locale: 'ru',
      series,
      isDemoHistory: true,
      includePersonalConsent: true,
      participantLabel: 'Иван И.',
      userObservations: 'Наблюдение',
    });
    expect(withConsent.participantLabel).toBe('Иван И.');
    expect(withConsent.userObservations).toBe('Наблюдение');
  });

  it('builds a valid PDF 1.4 binary from JPEG pages without external services', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([{ widthPx: 1240, heightPx: 1754, jpegBytes: fakeJpeg }]);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Type /Catalog');
    expect(text).toContain('/Type /Pages');
    expect(text).toContain('/Type /Page');
    expect(text).toContain('/Subtype /Image');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text.endsWith('%%EOF\n')).toBe(true);
  });
});

