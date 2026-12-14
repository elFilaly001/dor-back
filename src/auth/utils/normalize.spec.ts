import { normalizeEmail, normalizeName, normalizePhone } from './normalize';

describe('normalize', () => {
  it('writes every form of a Moroccan number the same way', () => {
    for (const phone of [
      '06 12-34-56-78',
      '212612345678',
      '00212 612 345 678',
      '+212 (0)612345678',
    ]) {
      expect(normalizePhone(phone)).toBe('+212612345678');
    }
  });

  it('cleans spaces and capitals', () => {
    expect(normalizeName('  Clinic   Smoke ')).toBe('Clinic Smoke');
    expect(normalizeEmail(' A@B.Com ')).toBe('a@b.com');
  });

  it('leaves other types for validation to reject', () => {
    expect(normalizePhone(5)).toBe(5);
    expect(normalizeName(undefined)).toBeUndefined();
  });
});
