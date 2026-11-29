import { BadRequestException } from '@nestjs/common';
import {
  IncludeInactiveQuerySchema,
  SearchQuerySchema,
  validateId,
} from './validation.util';

describe('validation.util', () => {
  it('accepts valid IDs and rejects empty or malformed IDs', () => {
    expect(validateId('cm3abc123_xyz-1')).toBe('cm3abc123_xyz-1');
    expect(() => validateId('')).toThrow(BadRequestException);
    expect(() => validateId('   ')).toThrow(BadRequestException);
    expect(() => validateId('bad id with spaces')).toThrow(BadRequestException);
    expect(() => validateId('bad/id')).toThrow(BadRequestException);
    expect(() => validateId('a'.repeat(65))).toThrow(BadRequestException);
  });

  it('validates search query length', () => {
    expect(SearchQuerySchema.safeParse({ q: 'Ravi' }).success).toBe(true);
    expect(
      SearchQuerySchema.safeParse({ q: 'a'.repeat(101) }).success
    ).toBe(false);
  });

  it('validates includeInactive boolean string', () => {
    expect(
      IncludeInactiveQuerySchema.safeParse({ includeInactive: 'true' }).success
    ).toBe(true);
    expect(
      IncludeInactiveQuerySchema.safeParse({ includeInactive: 'maybe' }).success
    ).toBe(false);
  });
});
