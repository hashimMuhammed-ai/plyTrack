import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Category } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lists categories ordered by name, optionally including inactive ones. */
  async findAll(includeInactive = false): Promise<Category[]> {
    return this.prisma.category.findMany({
      where: includeInactive ? undefined : { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Creates a new active expense category, rejecting case-insensitive duplicates. */
  async create(name: string): Promise<Category> {
    const trimmed = name.trim();
    const existing = await this.prisma.category.findFirst({
      where: { name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      throw new ConflictException(`Category "${existing.name}" already exists`);
    }

    return this.prisma.category.create({
      data: { name: trimmed, isActive: true },
    });
  }

  /** Renames and/or activates/deactivates an existing category. */
  async update(
    id: string,
    data: { name?: string; isActive?: boolean }
  ): Promise<Category> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Category not found');
    }

    const nextName = data.name?.trim();
    if (nextName !== undefined) {
      const duplicate = await this.prisma.category.findFirst({
        where: {
          id: { not: id },
          name: { equals: nextName, mode: 'insensitive' },
        },
      });
      if (duplicate) {
        throw new ConflictException(
          `Category "${duplicate.name}" already exists`
        );
      }
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
  }
}
