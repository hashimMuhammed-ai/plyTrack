import {
  getTodayKolkataIso,
  normalizeAmount,
  normalizeDateKolkata,
} from './normalization.util';

describe('normalizeAmount', () => {
  it('handles lakh and L formats', () => {
    expect(normalizeAmount('1 lakh')).toBe(100000);
    expect(normalizeAmount('1.5 lakhs')).toBe(150000);
    expect(normalizeAmount('1L')).toBe(100000);
    expect(normalizeAmount('2.25 l')).toBe(225000);
    expect(normalizeAmount('1 lac')).toBe(100000);
  });

  it('handles k and thousand formats', () => {
    expect(normalizeAmount('50k')).toBe(50000);
    expect(normalizeAmount('12.5K')).toBe(12500);
    expect(normalizeAmount('8 thousand')).toBe(8000);
  });

  it('handles Indian and standard comma grouping and currency symbols', () => {
    expect(normalizeAmount('1,00,000')).toBe(100000);
    expect(normalizeAmount('₹1,00,000')).toBe(100000);
    expect(normalizeAmount('₹ 45,000/-')).toBe(45000);
    expect(normalizeAmount('Rs. 1,25,500.50')).toBe(125500.5);
    expect(normalizeAmount('INR 3,500')).toBe(3500);
    expect(normalizeAmount('₹1L')).toBe(100000);
  });

  it('handles plain numbers and rejects invalid inputs', () => {
    expect(normalizeAmount(45000)).toBe(45000);
    expect(normalizeAmount('25000')).toBe(25000);
    expect(normalizeAmount(0)).toBe(0);

    expect(normalizeAmount(-100)).toBeNull();
    expect(normalizeAmount(Number.NaN)).toBeNull();
    expect(normalizeAmount('')).toBeNull();
    expect(normalizeAmount('abc')).toBeNull();
    expect(normalizeAmount('₹')).toBeNull();
  });
});

describe('normalizeDateKolkata', () => {
  // 2026-11-25T20:00:00Z is 2026-11-26T01:30:00+05:30 in Asia/Kolkata
  const kolkataMidnightCrossed = new Date('2026-11-25T20:00:00.000Z');

  it('computes today in Asia/Kolkata across UTC day boundaries', () => {
    expect(getTodayKolkataIso(kolkataMidnightCrossed)).toBe('2026-11-26');
    expect(normalizeDateKolkata(undefined, kolkataMidnightCrossed)).toBe(
      '2026-11-26'
    );
    expect(normalizeDateKolkata('', kolkataMidnightCrossed)).toBe('2026-11-26');
    expect(normalizeDateKolkata('today', kolkataMidnightCrossed)).toBe(
      '2026-11-26'
    );
  });

  it('resolves relative dates in Asia/Kolkata', () => {
    expect(normalizeDateKolkata('Yesterday', kolkataMidnightCrossed)).toBe(
      '2026-11-25'
    );
    expect(
      normalizeDateKolkata('day before yesterday', kolkataMidnightCrossed)
    ).toBe('2026-11-24');
    expect(normalizeDateKolkata('tomorrow', kolkataMidnightCrossed)).toBe(
      '2026-11-27'
    );
  });

  it('handles YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, and ISO timestamps', () => {
    expect(normalizeDateKolkata('2026-11-20', kolkataMidnightCrossed)).toBe(
      '2026-11-20'
    );
    expect(normalizeDateKolkata('26/11/2026', kolkataMidnightCrossed)).toBe(
      '2026-11-26'
    );
    expect(normalizeDateKolkata('05-11-2026', kolkataMidnightCrossed)).toBe(
      '2026-11-05'
    );
    expect(
      normalizeDateKolkata(
        '2026-11-25T20:00:00.000Z',
        kolkataMidnightCrossed
      )
    ).toBe('2026-11-26');
  });

  it('returns null for invalid dates', () => {
    expect(normalizeDateKolkata('2026-02-30')).toBeNull();
    expect(normalizeDateKolkata('31/04/2026')).toBeNull();
    expect(normalizeDateKolkata('not-a-date')).toBeNull();
  });
});
