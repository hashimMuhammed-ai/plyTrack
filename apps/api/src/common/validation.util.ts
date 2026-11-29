import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const IdParamSchema = z
  .string()
  .trim()
  .min(1, 'Invalid ID')
  .max(64, 'Invalid ID')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid ID format');

export function validateId(id: string, label = 'ID'): string {
  const parsed = IdParamSchema.safeParse(id);
  if (!parsed.success) {
    throw new BadRequestException(`Invalid ${label}`);
  }
  return parsed.data;
}

export const SearchQuerySchema = z.object({
  q: z.string().trim().max(100, 'Search query is too long').optional(),
  search: z.string().trim().max(100, 'Search query is too long').optional(),
});

export const IncludeInactiveQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'], {
      error: 'includeInactive must be "true" or "false"',
    })
    .optional(),
});
