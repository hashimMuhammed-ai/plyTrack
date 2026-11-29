import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransactionType } from '@plywood/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

interface StoredSupplier {
  id: string;
  name: string;
  phone: string | null;
  createdAt: Date;
}

interface StoredTransaction {
  id: string;
  type: TransactionType;
  date: Date;
  amount: string;
  amountPaid: string;
  categoryId: string | null;
  customerId: string | null;
  supplierId: string | null;
  itemName: string | null;
  quantity: string | null;
  unit: string | null;
  rawText: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

describe('Suppliers', () => {
  let controller: SuppliersController;
  let suppliers: StoredSupplier[];
  let transactions: StoredTransaction[];

  beforeEach(async () => {
    suppliers = [
      {
        id: 'sup-1',
        name: 'Suresh Timber',
        phone: '9876500001',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        id: 'sup-2',
        name: 'Kerala Veneers',
        phone: null,
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    ];

    transactions = [
      {
        id: 'tx-1',
        type: TransactionType.EXPENSE,
        date: new Date('2026-01-10T00:00:00.000Z'),
        amount: '60000.00',
        amountPaid: '10000.00',
        categoryId: 'cat-veneer',
        customerId: null,
        supplierId: 'sup-1',
        itemName: 'Veneer',
        quantity: null,
        unit: null,
        rawText: 'bought veneer from Suresh 60000 paid 10000',
        notes: null,
        createdAt: new Date('2026-01-10T10:00:00.000Z'),
        updatedAt: new Date('2026-01-10T10:00:00.000Z'),
        deletedAt: null,
      },
      {
        id: 'tx-2',
        type: TransactionType.PAYMENT_MADE,
        date: new Date('2026-01-11T00:00:00.000Z'),
        amount: '25000.00',
        amountPaid: '25000.00',
        categoryId: null,
        customerId: null,
        supplierId: 'sup-1',
        itemName: null,
        quantity: null,
        unit: null,
        rawText: 'paid Suresh 25000',
        notes: null,
        createdAt: new Date('2026-01-11T10:00:00.000Z'),
        updatedAt: new Date('2026-01-11T10:00:00.000Z'),
        deletedAt: null,
      },
      {
        id: 'tx-deleted',
        type: TransactionType.EXPENSE,
        date: new Date('2026-01-12T00:00:00.000Z'),
        amount: '15000.00',
        amountPaid: '0.00',
        categoryId: 'cat-wood',
        customerId: null,
        supplierId: 'sup-1',
        itemName: null,
        quantity: null,
        unit: null,
        rawText: 'deleted expense',
        notes: null,
        createdAt: new Date('2026-01-12T10:00:00.000Z'),
        updatedAt: new Date('2026-01-12T10:00:00.000Z'),
        deletedAt: new Date('2026-01-12T11:00:00.000Z'),
      },
    ];

    const prismaMock = {
      supplier: {
        findMany: jest.fn(() =>
          Promise.resolve(
            [...suppliers]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((s) => ({
                ...s,
                transactions: transactions.filter(
                  (t) => t.supplierId === s.id && t.deletedAt === null
                ),
              }))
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
              suppliers.find(
                (s) =>
                  s.name.toLowerCase() === where.name.equals.toLowerCase() &&
                  (!where.id?.not || s.id !== where.id.not)
              ) ?? null
            )
        ),
        findUnique: jest.fn(
          ({
            where,
            include,
          }: {
            where: { id: string };
            include?: { transactions?: unknown };
          }) => {
            const s = suppliers.find((item) => item.id === where.id);
            if (!s) return Promise.resolve(null);
            if (include?.transactions) {
              return Promise.resolve({
                ...s,
                transactions: transactions
                  .filter((t) => t.supplierId === s.id && t.deletedAt === null)
                  .sort((a, b) => b.date.getTime() - a.date.getTime()),
              });
            }
            return Promise.resolve(s);
          }
        ),
        create: jest.fn(
          ({ data }: { data: { name: string; phone: string | null } }) => {
            const created: StoredSupplier = {
              id: `sup-${suppliers.length + 1}`,
              name: data.name,
              phone: data.phone,
              createdAt: new Date('2026-01-15T00:00:00.000Z'),
            };
            suppliers.push(created);
            return Promise.resolve(created);
          }
        ),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: { name?: string; phone?: string | null };
          }) => {
            const item = suppliers.find((s) => s.id === where.id);
            if (!item) throw new Error('Not found');
            if (data.name !== undefined) item.name = data.name;
            if (data.phone !== undefined) item.phone = data.phone;
            return Promise.resolve(item);
          }
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [SuppliersController],
      providers: [
        SuppliersService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = moduleRef.get(SuppliersController);
  });

  it('lists suppliers with computed balances', async () => {
    const list = await controller.findAll();
    expect(list).toHaveLength(2);
    const suresh = list.find((s) => s.id === 'sup-1');
    // 60000 - 10000 - 25000 = 25000 (deleted tx ignored)
    expect(suresh?.balance).toBe(25000);
  });

  it('supports case-insensitive and fuzzy name search', async () => {
    const exact = await controller.findAll('suresh timber');
    expect(exact.map((s) => s.name)).toEqual(['Suresh Timber']);

    const fuzzy = await controller.findAll('Srush');
    expect(fuzzy.map((s) => s.name)).toContain('Suresh Timber');
  });

  it('returns supplier detail with ledger and computed balance', async () => {
    const detail = await controller.findOne('sup-1');
    expect(detail.supplier.name).toBe('Suresh Timber');
    expect(detail.supplier.balance).toBe(25000);
    expect(detail.transactions).toHaveLength(2);
    expect(detail.transactions[0].id).toBe('tx-2');
  });

  it('creates a supplier and rejects case-insensitive duplicate names', async () => {
    const created = await controller.create({
      name: 'Malabar Glue Co',
      phone: '9888888888',
    });
    expect(created.name).toBe('Malabar Glue Co');
    expect(created.balance).toBe(0);

    await expect(
      controller.create({ name: 'MALABAR GLUE CO' })
    ).rejects.toThrow(ConflictException);
  });

  it('updates a supplier and rejects duplicate name on rename', async () => {
    const updated = await controller.update('sup-2', {
      name: 'Kerala Ply Veneers',
      phone: '9000000000',
    });
    expect(updated.name).toBe('Kerala Ply Veneers');
    expect(updated.phone).toBe('9000000000');

    await expect(
      controller.update('sup-2', { name: 'suresh timber' })
    ).rejects.toThrow(ConflictException);
  });

  it('throws BadRequestException on invalid input and NotFoundException on missing supplier', async () => {
    await expect(controller.create({ name: '' })).rejects.toThrow(
      BadRequestException
    );
    await expect(controller.findOne('missing')).rejects.toThrow(
      NotFoundException
    );
    await expect(
      controller.update('missing', { name: 'Test' })
    ).rejects.toThrow(NotFoundException);
  });
});
