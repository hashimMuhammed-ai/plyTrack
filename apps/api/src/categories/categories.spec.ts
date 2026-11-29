import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_CATEGORIES } from '../../../../libs/shared-types/src/lib/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

describe('Categories', () => {
  let controller: CategoriesController;
  let store: Array<{ id: string; name: string; isActive: boolean }>;

  beforeEach(async () => {
    store = DEFAULT_CATEGORIES.map((name, idx) => ({
      id: `cat-${idx + 1}`,
      name,
      isActive: true,
    }));

    const prismaMock = {
      category: {
        findMany: jest.fn(({ where }: { where?: { isActive?: boolean } }) =>
          Promise.resolve(
            store
              .filter((c) =>
                where?.isActive !== undefined ? c.isActive === where.isActive : true
              )
              .sort((a, b) => a.name.localeCompare(b.name))
          )
        ),
        findFirst: jest.fn(
          ({
            where,
          }: {
            where: {
              id?: { not: string };
              name: { equals: string; mode: string };
            };
          }) =>
            Promise.resolve(
              store.find(
                (c) =>
                  c.name.toLowerCase() === where.name.equals.toLowerCase() &&
                  (!where.id?.not || c.id !== where.id.not)
              ) ?? null
            )
        ),
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(store.find((c) => c.id === where.id) ?? null)
        ),
        create: jest.fn(
          ({ data }: { data: { name: string; isActive: boolean } }) => {
            const created = {
              id: `cat-${store.length + 1}`,
              name: data.name,
              isActive: data.isActive,
            };
            store.push(created);
            return Promise.resolve(created);
          }
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: { name?: string; isActive?: boolean };
          }) => {
            const item = store.find((c) => c.id === where.id);
            if (!item) throw new Error('Not found');
            if (data.name !== undefined) item.name = data.name;
            if (data.isActive !== undefined) item.isActive = data.isActive;
            return Promise.resolve(item);
          }
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [
        CategoriesService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = moduleRef.get(CategoriesController);
  });

  it('lists all 11 seeded active categories', async () => {
    const categories = await controller.findAll();
    expect(categories).toHaveLength(11);
    expect(categories.map((c) => c.name)).toContain('Wood');
  });

  it('creates a new category and rejects case-insensitive duplicates', async () => {
    const created = await controller.create({ name: 'Packaging' });
    expect(created.name).toBe('Packaging');
    expect(created.isActive).toBe(true);

    await expect(controller.create({ name: 'packaging' })).rejects.toThrow(
      ConflictException
    );
  });

  it('renames and deactivates a category, hiding it unless includeInactive=true', async () => {
    const renamed = await controller.update('cat-1', { name: 'Timber' });
    expect(renamed.name).toBe('Timber');

    const deactivated = await controller.update('cat-1', { isActive: false });
    expect(deactivated.isActive).toBe(false);

    const activeOnly = await controller.findAll();
    expect(activeOnly.find((c) => c.id === 'cat-1')).toBeUndefined();

    const withInactive = await controller.findAll('true');
    expect(withInactive.find((c) => c.id === 'cat-1')?.isActive).toBe(false);
  });

  it('throws NotFoundException when updating a missing category', async () => {
    await expect(
      controller.update('missing-id', { name: 'Anything' })
    ).rejects.toThrow(NotFoundException);
  });
});
