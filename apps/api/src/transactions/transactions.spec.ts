import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { TransactionType } from '@plywood/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';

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

describe('Transactions', () => {
  let controller: TransactionsController;
  let store: StoredTransaction[];

  const categories = [{ id: 'cat-wood', name: 'Wood', isActive: true }];
  const customers = [{ id: 'cust-1', name: 'Ravi Kumar' }];
  const suppliers = [{ id: 'sup-1', name: 'Suresh Timber' }];

  beforeEach(async () => {
    store = [];

    const matchesWhere = (
      tx: StoredTransaction,
      where: {
        id?: string;
        deletedAt?: null;
        type?: TransactionType;
        categoryId?: string;
        customerId?: string;
        supplierId?: string;
        date?: { gte?: Date; lte?: Date };
      } = {}
    ): boolean => {
      if (where.id !== undefined && tx.id !== where.id) return false;
      if (where.deletedAt === null && tx.deletedAt !== null) return false;
      if (where.type !== undefined && tx.type !== where.type) return false;
      if (where.categoryId !== undefined && tx.categoryId !== where.categoryId)
        return false;
      if (where.customerId !== undefined && tx.customerId !== where.customerId)
        return false;
      if (where.supplierId !== undefined && tx.supplierId !== where.supplierId)
        return false;
      if (where.date?.gte && tx.date < where.date.gte) return false;
      if (where.date?.lte && tx.date > where.date.lte) return false;
      return true;
    };

    const prismaMock = {
      category: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(categories.find((c) => c.id === where.id) ?? null)
        ),
      },
      customer: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(customers.find((c) => c.id === where.id) ?? null)
        ),
      },
      supplier: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(suppliers.find((s) => s.id === where.id) ?? null)
        ),
      },
      transaction: {
        findMany: jest.fn(
          ({
            where,
            skip = 0,
            take = 20,
          }: {
            where?: Record<string, unknown>;
            skip?: number;
            take?: number;
          }) => {
            const filtered = store
              .filter((tx) => matchesWhere(tx, where as never))
              .sort((a, b) => b.date.getTime() - a.date.getTime());
            return Promise.resolve(filtered.slice(skip, skip + take));
          }
        ),
        count: jest.fn(({ where }: { where?: Record<string, unknown> }) =>
          Promise.resolve(
            store.filter((tx) => matchesWhere(tx, where as never)).length
          )
        ),
        findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(
            store.find((tx) => matchesWhere(tx, where as never)) ?? null
          )
        ),
        create: jest.fn(({ data }: { data: Omit<StoredTransaction, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> }) => {
          const now = new Date('2026-01-15T10:00:00.000Z');
          const created: StoredTransaction = {
            ...data,
            id: `tx-${store.length + 1}`,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          };
          store.push(created);
          return Promise.resolve(created);
        }),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: Partial<StoredTransaction>;
          }) => {
            const tx = store.find((t) => t.id === where.id);
            if (!tx) throw new Error('Not found');
            Object.assign(tx, data, { updatedAt: new Date() });
            return Promise.resolve(tx);
          }
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = moduleRef.get(TransactionsController);
  });

  it('creates all four transaction types and lists them with filters and pagination', async () => {
    const expense = await controller.create({
      type: TransactionType.EXPENSE,
      date: '2026-01-10',
      amount: 100000,
      categoryId: 'cat-wood',
      rawText: 'wood buyed 100000',
    });
    expect(expense.amountPaid).toBe(100000);

    const sale = await controller.create({
      type: TransactionType.SALE,
      date: '2026-01-11',
      amount: 45000,
      amountPaid: 20000,
      customerId: 'cust-1',
      itemName: 'Plywood',
      quantity: 20,
      unit: 'sheets',
      rawText: 'sold 20 sheets to Ravi 45000 paid 20000',
    });
    expect(sale.customerId).toBe('cust-1');

    const paymentIn = await controller.create({
      type: TransactionType.PAYMENT_RECEIVED,
      date: '2026-01-12',
      amount: 20000,
      customerId: 'cust-1',
      rawText: 'Ravi paid 20000',
    });
    expect(paymentIn.amountPaid).toBe(20000);

    const paymentOut = await controller.create({
      type: TransactionType.PAYMENT_MADE,
      date: '2026-01-13',
      amount: 25000,
      supplierId: 'sup-1',
      rawText: 'paid Suresh 25000',
    });
    expect(paymentOut.supplierId).toBe('sup-1');

    const all = await controller.findAll({});
    expect(all.total).toBe(4);
    expect(all.data).toHaveLength(4);

    const salesOnly = await controller.findAll({ type: TransactionType.SALE });
    expect(salesOnly.total).toBe(1);
    expect(salesOnly.data[0].id).toBe(sale.id);

    const byCustomer = await controller.findAll({ customer: 'cust-1' });
    expect(byCustomer.total).toBe(2);

    const byCategory = await controller.findAll({ categoryId: 'cat-wood' });
    expect(byCategory.total).toBe(1);

    const byDateRange = await controller.findAll({
      from: '2026-01-11',
      to: '2026-01-12',
    });
    expect(byDateRange.total).toBe(2);

    const page1 = await controller.findAll({ page: '1', limit: '2' });
    expect(page1.data).toHaveLength(2);
    expect(page1.totalPages).toBe(2);
  });

  it('validates type-specific required fields', async () => {
    // SALE with amountPaid < amount needs customerId
    await expect(
      controller.create({
        type: TransactionType.SALE,
        amount: 45000,
        amountPaid: 20000,
      })
    ).rejects.toThrow(BadRequestException);

    // EXPENSE needs categoryId
    await expect(
      controller.create({
        type: TransactionType.EXPENSE,
        amount: 5000,
      })
    ).rejects.toThrow(BadRequestException);

    // EXPENSE with amountPaid < amount needs supplierId
    await expect(
      controller.create({
        type: TransactionType.EXPENSE,
        amount: 60000,
        amountPaid: 10000,
        categoryId: 'cat-wood',
      })
    ).rejects.toThrow(BadRequestException);

    // PAYMENT_RECEIVED needs customerId and amountPaid === amount
    await expect(
      controller.create({
        type: TransactionType.PAYMENT_RECEIVED,
        amount: 20000,
      })
    ).rejects.toThrow(BadRequestException);

    await expect(
      controller.create({
        type: TransactionType.PAYMENT_RECEIVED,
        amount: 20000,
        amountPaid: 10000,
        customerId: 'cust-1',
      })
    ).rejects.toThrow(BadRequestException);

    // PAYMENT_MADE needs supplierId
    await expect(
      controller.create({
        type: TransactionType.PAYMENT_MADE,
        amount: 25000,
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('updates and soft-deletes transactions, excluding deleted ones from queries', async () => {
    const created = await controller.create({
      type: TransactionType.SALE,
      date: '2026-01-10',
      amount: 10000,
      customerId: 'cust-1',
      rawText: 'sale 10000',
    });

    const updated = await controller.update(created.id, {
      amountPaid: 4000,
      notes: 'Partial payment',
    });
    expect(updated.amountPaid).toBe(4000);
    expect(updated.notes).toBe('Partial payment');

    // Updating a SALE to remove customerId when amountPaid < amount must fail
    await expect(
      controller.update(created.id, { customerId: null })
    ).rejects.toThrow(BadRequestException);

    const deleted = await controller.remove(created.id);
    expect(deleted.deletedAt).toBeTruthy();

    await expect(controller.findOne(created.id)).rejects.toThrow(
      NotFoundException
    );
    const list = await controller.findAll({});
    expect(list.total).toBe(0);
  });
});
