import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import {
  IncludeInactiveQuerySchema,
  validateId,
} from '../common/validation.util';
import { Category } from '../generated/prisma/client';
import { CategoriesService } from './categories.service';

const CreateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(100),
});

const UpdateCategorySchema = z
  .object({
    name: z.string().trim().min(1, 'Category name cannot be empty').max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => data.name !== undefined || data.isActive !== undefined, {
    message: 'At least one of name or isActive must be provided',
  });

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  async findAll(
    @Query('includeInactive') includeInactive?: string
  ): Promise<Category[]> {
    const parsed = IncludeInactiveQuerySchema.safeParse({ includeInactive });
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid query parameter'
      );
    }
    return this.categoriesService.findAll(
      parsed.data.includeInactive === 'true'
    );
  }

  @Post()
  async create(@Body() body: unknown): Promise<Category> {
    const parsed = CreateCategorySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid category payload'
      );
    }
    return this.categoriesService.create(parsed.data.name);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown
  ): Promise<Category> {
    const validId = validateId(id, 'category ID');
    const parsed = UpdateCategorySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid category update payload'
      );
    }
    return this.categoriesService.update(validId, parsed.data);
  }
}
