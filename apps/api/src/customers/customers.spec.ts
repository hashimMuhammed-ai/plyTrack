import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransactionType } from '@plywood/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

interface StoredCustomer {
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

describe('Customers', () => {
  let controller: CustomersController;
  let customers: StoredCustomer[];
  let transactions: StoredTransaction[];

  beforeEach(async () => {
    customers = [
      {
        id: 'cust-1',
        name: 'Ravi Kumar',
        phone: '9876543210',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        id: 'cust-2',
        name: 'Anil Traders',
        phone: null,
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
      },
    ];

    transactions = [
      {
        id: 'tx-1',
        type: TransactionType.SALE,
        date: new Date('2026-01-10T00:00:00.000Z'),
        amount: '45000.00',
        amountPaid: '20000.00',
        categoryId: null,
        customerId: 'cust-1',
        supplierId: null,
        itemName: 'Plywood',
        quantity: '20.000',
        unit: 'sheets',
        rawText: 'sold 20 sheets to Ravi 45000 paid 20000',
        notes: null,
        createdAt: new Date('2026-01-10T10:00:00.000Z'),
        updatedAt: new Date('2026-01-10T10:00:00.000Z'),
        deletedAt: null,
      },
      {
        id: 'tx-2',
        type: TransactionType.PAYMENT_RECEIVED,
        date: new Date('2026-01-11T00:00:00.000Z'),
        amount: '10000.00',
        amountPaid: '10000.00',
        categoryId: null,
        customerId: 'cust-1',
        supplierId: null,
        itemName: null,
        quantity: null,
        unit: null,
        rawText: 'Ravi paid 10000',
        notes: null,
        createdAt: new Date('2026-01-11T10:00:00.000Z'),
        updatedAt: new Date('2026-01-11T10:00:00.000Z'),
        deletedAt: null,
      },
      {
        id: 'tx-deleted',
        type: TransactionType.SALE,
        date: new Date('2026-01-12T00:00:00.000Z'),
        amount: '5000.00',
        amountPaid: '0.00',
        categoryId: null,
        customerId: 'cust-1',
        supplierId: null,
        itemName: null,
        quantity: null,
        unit: null,
        rawText: 'deleted sale',
        notes: null,
        createdAt: new Date('2026-01-12T10:00:00.000Z'),
        updatedAt: new Date('2026-01-12T10:00:00.000Z'),
        deletedAt: new Date('2026-01-12T11:00:00.000Z'),
      },
    ];

    const prismaMock = {
      customer: {
        findMany: jest.fn(() =>
          Promise.resolve(
            [...customers]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => ({
                ...c,
                transactions: transactions.filter(
                  (t) => t.customerId === c.id && t.deletedAt === null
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
              customers.find(
                (c) =>
                  c.name.toLowerCase() === where.name.equals.toLowerCase() &&
                  (!where.id?.not || c.id !== where.id.not)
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
            const c = customers.find((item) => item.id === where.id);
            if (!c) return Promise.resolve(null);
            if (include?.transactions) {
              return Promise.resolve({
                ...c,
                transactions: transactions
                  .filter((t) => t.customerId === c.id && t.deletedAt === null)
                  .sort((a, b) => b.date.getTime() - a.date.getTime()),
              });
            }
            return Promise.resolve(c);
          }
        ),
        create: jest.fn(
          ({ data }: { data: { name: string; phone: string | null } }) => {
            const created: StoredCustomer = {
              id: `cust-${customers.length + 1}`,
              name: data.name,
              phone: data.phone,
              createdAt: new Date('2026-01-15T00:00:00.000Z'),
            };
            customers.push(created);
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
            const item = customers.find((c) => c.id === where.id);
            if (!item) throw new Error('Not found');
            if (data.name !== undefined) item.name = data.name;
            if (data.phone !== undefined) item.phone = data.phone;
            return Promise.resolve(item);
          }
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [CustomersController],
      providers: [
        CustomersService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = moduleRef.get(CustomersController);
  });

  it('lists customers with computed balances', async () => {
    const list = await controller.findAll();
    expect(list).toHaveLength(2);
    const ravi = list.find((c) => c.id === 'cust-1');
    // 45000 - 20000 - 10000 = 15000 (deleted tx ignored)
    expect(ravi?.balance).toBe(15000);
  });

  it('supports case-insensitive and fuzzy name search', async () => {
    const exact = await controller.findAll('ravi kumar');
    expect(exact.map((c) => c.name)).toEqual(['Ravi Kumar']);

    const fuzzy = await controller.findAll('Rvai');
    expect(fuzzy.map((c) => c.name)).toContain('Ravi Kumar');
  });

  it('returns customer detail with ledger and computed balance', async () => {
    const detail = await controller.findOne('cust-1');
    expect(detail.customer.name).toBe('Ravi Kumar');
    expect(detail.customer.balance).toBe(15000);
    expect(detail.transactions).toHaveLength(2);
    expect(detail.transactions[0].id).toBe('tx-2');
  });

  it('creates a customer and rejects case-insensitive duplicate names', async () => {
    const created = await controller.create({
      name: 'Meera Interiors',
      phone: '9999999999',
    });
    expect(created.name).toBe('Meera Interiors');
    expect(created.balance).toBe(0);

    await expect(
      controller.create({ name: 'meera interiors' })
    ).rejects.toThrow(ConflictException);
  });

  it('updates a customer and rejects duplicate name on rename', async () => {
    const updated = await controller.update('cust-2', {
      name: 'Anil Plywoods',
      phone: '9123456789',
    });
    expect(updated.name).toBe('Anil Plywoods');
    expect(updated.phone).toBe('9123456789');

    await expect(
      controller.update('cust-2', { name: 'ravi kumar' })
    ).rejects.toThrow(ConflictException);
  });

  it('throws BadRequestException on invalid input and NotFoundException on missing customer', async () => {
    await expect(controller.create({ name: '   ' })).rejects.toThrow(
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
