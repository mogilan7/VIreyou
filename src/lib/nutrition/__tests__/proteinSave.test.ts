import { describe, it, expect } from 'vitest';
import { calcProteinShield, type ProteinInput } from '../proteinShield';
import { buildProteinSavePayload } from '../proteinSavePayload';

describe('UX-005 Protein Shield Save Payload Builder', () => {
  it('builds a complete, well-typed payload matching exact calculated inputs and displayed result', () => {
    const input: ProteinInput = {
      sex: 'female',
      age: 35,
      weightKg: 65,
      heightCm: 170,
      activity: 'moderate',
      goal: 'maintain',
      kidneyDisease: 'no',
      mealsPerDay: 3,
    };
    const result = calcProteinShield(input);
    const payload = buildProteinSavePayload(input, result, 'г белка в день');

    expect(payload).not.toBeNull();
    expect(payload!.testType).toBe('protein');
    expect(payload!.score).toBe(Math.round((result.gramsLow! + result.gramsHigh!) / 2));
    expect(payload!.interpretation).toBe(`${result.gramsLow}–${result.gramsHigh} г белка в день`);
    expect(payload!.rawData).toMatchObject({
      gender: 'female',
      age: 35,
      weight: 65,
      height: 170,
      activity: 'moderate',
      goal: 'maintain',
      kidneyDisease: 'no',
      mealsPerDay: 3,
      results: result,
    });
  });

  it('refuses to build a save payload for see_doctor kidney results or missing inputs', () => {
    const kidneyInput: ProteinInput = {
      sex: 'male',
      age: 58,
      weightKg: 82,
      heightCm: 176,
      activity: 'low',
      goal: 'maintain',
      kidneyDisease: 'yes',
      mealsPerDay: 3,
    };
    const kidneyRes = calcProteinShield(kidneyInput);
    expect(kidneyRes.status).toBe('see_doctor');
    expect(buildProteinSavePayload(kidneyInput, kidneyRes, 'г белка в день')).toBeNull();
    expect(buildProteinSavePayload(null, null, 'г белка в день')).toBeNull();
  });

  it('preserves decimal weight and custom meals count without ReferenceError', () => {
    const input: ProteinInput = {
      sex: 'male',
      age: 68,
      weightKg: 74.5,
      heightCm: 175,
      activity: 'strength',
      goal: 'gain_muscle',
      kidneyDisease: 'unknown',
      mealsPerDay: 4,
    };
    const result = calcProteinShield(input);
    const payload = buildProteinSavePayload(input, result, 'g protein/day');

    expect(payload).not.toBeNull();
    expect(payload!.rawData.weight).toBe(74.5);
    expect(payload!.rawData.age).toBe(68);
    expect(payload!.rawData.height).toBe(175);
    expect(payload!.rawData.mealsPerDay).toBe(4);
  });
});
