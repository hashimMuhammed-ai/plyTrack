import { formatINR } from './currency';

describe('formatINR', () => {
  it('formats small integers without commas', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(500)).toBe('₹500');
  });

  it('formats thousands, lakhs, and crores with Indian grouping', () => {
    expect(formatINR(3500)).toBe('₹3,500');
    expect(formatINR(45000)).toBe('₹45,000');
    expect(formatINR(100000)).toBe('₹1,00,000');
    expect(formatINR(1234567)).toBe('₹12,34,567');
    expect(formatINR(10000000)).toBe('₹1,00,00,000');
  });

  it('handles negative numbers and numeric strings', () => {
    expect(formatINR(-25000)).toBe('-₹25,000');
    expect(formatINR('100000')).toBe('₹1,00,000');
    expect(formatINR('1,50,000')).toBe('₹1,50,000');
  });

  it('handles decimals and options', () => {
    expect(formatINR(1250.5)).toBe('₹1,250.50');
    expect(formatINR(1000, { showDecimals: true })).toBe('₹1,000.00');
    expect(formatINR(1250.5, { showDecimals: false })).toBe('₹1,251');
    expect(formatINR(100000, { showSymbol: false })).toBe('1,00,000');
  });

  it('handles nullish or invalid inputs safely', () => {
    expect(formatINR(null)).toBe('₹0');
    expect(formatINR(undefined)).toBe('₹0');
    expect(formatINR('not-a-number')).toBe('₹0');
  });
});
