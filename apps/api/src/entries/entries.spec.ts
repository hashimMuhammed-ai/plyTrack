import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DEFAULT_CATEGORIES, TransactionType } from '@plywood/shared-types';
import { CategoriesService } from '../categories/categories.service';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import { TransactionsService } from '../transactions/transactions.service';
import { EntriesController } from './entries.controller';
import { EntriesService } from './entries.service';
import { LLM_FETCH, LlmService } from './llm.service';
import { PartyMatcherService } from './party-matcher.service';

const ACTIVE_CATEGORIES = DEFAULT_CATEGORIES.map((name, idx) => ({
  id: `cat-${idx + 1}`,
  name,
  isActive: true,
}));

const CATEGORY_ID_BY_NAME = Object.fromEntries(
  ACTIVE_CATEGORIES.map((c) => [c.name, c.id])
);

function makeGeminiResponse(modelJson: Record<string, unknown>): Response {
  return {
    ok: true,
    status: 200,
    json: jest.fn().mockResolvedValue({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(modelJson) }],
          },
        },
      ],
    }),
  } as unknown as Response;
}

describe('EntriesController & EntriesService (POST /entries/parse)', () => {
  const originalApiKey = process.env['GEMINI_API_KEY'];
  let controller: EntriesController;
  let fetchMock: jest.Mock;
  let categoriesFindAllMock: jest.Mock;
  let prismaMock: {
    customer: { findMany: jest.Mock; create: jest.Mock; update: jest.Mock };
    supplier: { findMany: jest.Mock; create: jest.Mock; update: jest.Mock };
    transaction: { create: jest.Mock; update: jest.Mock };
  };

  beforeEach(async () => {
    process.env['GEMINI_API_KEY'] = 'test-gemini-key';
    fetchMock = jest.fn();
    categoriesFindAllMock = jest.fn().mockResolvedValue(ACTIVE_CATEGORIES);

    prismaMock = {
      customer: {
        findMany: jest.fn().mockResolvedValue([{ id: 'cust-1', name: 'Ravi' }]),
        create: jest.fn(),
        update: jest.fn(),
      },
      supplier: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'sup-1', name: 'Suresh' }]),
        create: jest.fn(),
        update: jest.fn(),
      },
      transaction: {
        create: jest.fn(),
        update: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [EntriesController],
      providers: [
        EntriesService,
        LlmService,
        PartyMatcherService,
        { provide: LLM_FETCH, useValue: fetchMock },
        {
          provide: CategoriesService,
          useValue: { findAll: categoriesFindAllMock },
        },
        {
          provide: CustomersService,
          useValue: { create: jest.fn() },
        },
        {
          provide: SuppliersService,
          useValue: { create: jest.fn() },
        },
        {
          provide: TransactionsService,
          useValue: { create: jest.fn() },
        },
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = moduleRef.get(EntriesController);
  });

  afterAll(() => {
    if (originalApiKey === undefined) {
      delete process.env['GEMINI_API_KEY'];
    } else {
      process.env['GEMINI_API_KEY'] = originalApiKey;
    }
  });

  it('rejects empty or invalid parse request bodies', async () => {
    await expect(controller.parse({})).rejects.toThrow(BadRequestException);
    await expect(controller.parse({ text: '   ' })).rejects.toThrow(
      BadRequestException
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      text: 'wood buyed 100000',
      modelOutput: {
        type: 'EXPENSE',
        amount: 100000,
        amountPaid: 100000,
        categoryName: 'Wood',
        itemName: 'wood',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.EXPENSE,
        categoryId: CATEGORY_ID_BY_NAME['Wood'],
        amount: 100000,
        amountPaid: 100000,
        itemName: 'wood',
        needsClarification: false,
      },
    },
    {
      text: 'labour 8000',
      modelOutput: {
        type: 'EXPENSE',
        amount: 8000,
        amountPaid: 8000,
        categoryName: 'Labour',
        itemName: 'labour',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.EXPENSE,
        categoryId: CATEGORY_ID_BY_NAME['Labour'],
        amount: 8000,
        amountPaid: 8000,
        itemName: 'labour',
        needsClarification: false,
      },
    },
    {
      text: 'transport charge 3500',
      modelOutput: {
        type: 'EXPENSE',
        amount: 3500,
        amountPaid: 3500,
        categoryName: 'Transport',
        itemName: 'transport charge',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.EXPENSE,
        categoryId: CATEGORY_ID_BY_NAME['Transport'],
        amount: 3500,
        amountPaid: 3500,
        itemName: 'transport charge',
        needsClarification: false,
      },
    },
    {
      text: 'sold 20 sheets to Ravi 45000',
      modelOutput: {
        type: 'SALE',
        amount: 45000,
        amountPaid: 45000,
        categoryName: null,
        itemName: null,
        quantity: 20,
        unit: 'sheets',
        customerName: 'Ravi',
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.SALE,
        amount: 45000,
        amountPaid: 45000,
        quantity: 20,
        unit: 'sheets',
        customerName: 'Ravi',
        customerMatches: [{ id: 'cust-1', name: 'Ravi' }],
        needsClarification: false,
      },
    },
    {
      text: 'sold 20 sheets to Ravi 45000 paid 20000',
      modelOutput: {
        type: 'SALE',
        amount: 45000,
        amountPaid: 20000,
        categoryName: null,
        itemName: null,
        quantity: 20,
        unit: 'sheets',
        customerName: 'Ravi',
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.SALE,
        amount: 45000,
        amountPaid: 20000,
        quantity: 20,
        unit: 'sheets',
        customerName: 'Ravi',
        customerMatches: [{ id: 'cust-1', name: 'Ravi' }],
        needsClarification: false,
      },
    },
    {
      text: 'bought veneer from Suresh 60000 paid 10000',
      modelOutput: {
        type: 'EXPENSE',
        amount: 60000,
        amountPaid: 10000,
        categoryName: 'Veneer',
        itemName: 'veneer',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: 'Suresh',
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.EXPENSE,
        categoryId: CATEGORY_ID_BY_NAME['Veneer'],
        amount: 60000,
        amountPaid: 10000,
        itemName: 'veneer',
        supplierName: 'Suresh',
        supplierMatches: [{ id: 'sup-1', name: 'Suresh' }],
        needsClarification: false,
      },
    },
    {
      text: 'Ravi paid 20000',
      modelOutput: {
        type: 'PAYMENT_RECEIVED',
        amount: 20000,
        amountPaid: 20000,
        categoryName: null,
        itemName: null,
        quantity: null,
        unit: null,
        customerName: 'Ravi',
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.PAYMENT_RECEIVED,
        amount: 20000,
        amountPaid: 20000,
        customerName: 'Ravi',
        customerMatches: [{ id: 'cust-1', name: 'Ravi' }],
        needsClarification: false,
      },
    },
    {
      text: 'paid Suresh 25000',
      modelOutput: {
        type: 'PAYMENT_MADE',
        amount: 25000,
        amountPaid: 25000,
        categoryName: null,
        itemName: null,
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: 'Suresh',
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.PAYMENT_MADE,
        amount: 25000,
        amountPaid: 25000,
        supplierName: 'Suresh',
        supplierMatches: [{ id: 'sup-1', name: 'Suresh' }],
        needsClarification: false,
      },
    },
    {
      text: '1 lakh for wood',
      modelOutput: {
        type: 'EXPENSE',
        amount: 100000,
        amountPaid: 100000,
        categoryName: 'Wood',
        itemName: 'wood',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.EXPENSE,
        categoryId: CATEGORY_ID_BY_NAME['Wood'],
        amount: 100000,
        amountPaid: 100000,
        itemName: 'wood',
        needsClarification: false,
      },
    },
    {
      text: 'wood 1L',
      modelOutput: {
        type: 'EXPENSE',
        amount: 100000,
        amountPaid: 100000,
        categoryName: 'Wood',
        itemName: 'wood',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      },
      expected: {
        type: TransactionType.EXPENSE,
        categoryId: CATEGORY_ID_BY_NAME['Wood'],
        amount: 100000,
        amountPaid: 100000,
        itemName: 'wood',
        needsClarification: false,
      },
    },
  ])(
    'parses brief example "$text" into a draft and saves nothing',
    async ({ text, modelOutput, expected }) => {
      fetchMock.mockResolvedValueOnce(makeGeminiResponse(modelOutput));

      const draft = await controller.parse({ text });

      expect(categoriesFindAllMock).toHaveBeenCalledWith(false);
      expect(draft).toMatchObject({
        ...expected,
        rawText: text,
        date: '2026-11-26',
      });

      // Verify nothing was persisted to the database
      expect(prismaMock.transaction.create).not.toHaveBeenCalled();
      expect(prismaMock.transaction.update).not.toHaveBeenCalled();
      expect(prismaMock.customer.create).not.toHaveBeenCalled();
      expect(prismaMock.customer.update).not.toHaveBeenCalled();
      expect(prismaMock.supplier.create).not.toHaveBeenCalled();
      expect(prismaMock.supplier.update).not.toHaveBeenCalled();
    }
  );

  it('adds party clarification question when extracted name only fuzzy-matches', async () => {
    prismaMock.customer.findMany.mockResolvedValueOnce([
      { id: 'cust-1', name: 'Ravi K' },
    ]);
    fetchMock.mockResolvedValueOnce(
      makeGeminiResponse({
        type: 'SALE',
        amount: 45000,
        amountPaid: 45000,
        categoryName: null,
        itemName: null,
        quantity: 20,
        unit: 'sheets',
        customerName: 'Ravi',
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    const draft = await controller.parse({
      text: 'sold 20 sheets to Ravi 45000',
    });

    expect(draft.customerMatches).toEqual([{ id: 'cust-1', name: 'Ravi K' }]);
    expect(draft.needsClarification).toBe(true);
    expect(draft.clarificationQuestions).toEqual([
      'Did you mean Ravi K, or is this a new customer?',
    ]);
  });
});

describe('EntriesController & EntriesService (POST /entries/confirm)', () => {
  let controller: EntriesController;
  let customersService: CustomersService;
  let suppliersService: SuppliersService;
  let transactionsService: TransactionsService;

  let customersStore: Array<{
    id: string;
    name: string;
    phone: string | null;
    createdAt: Date;
  }>;
  let suppliersStore: Array<{
    id: string;
    name: string;
    phone: string | null;
    createdAt: Date;
  }>;
  let transactionsStore: Array<{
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
  }>;

  beforeEach(async () => {
    customersStore = [];
    suppliersStore = [];
    transactionsStore = [];

    const prismaMock = {
      category: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(
            ACTIVE_CATEGORIES.find((c) => c.id === where.id) ?? null
          )
        ),
      },
      customer: {
        findFirst: jest.fn(
          ({
            where,
          }: {
            where: { name?: { equals: string } };
          }) => {
            const target = where.name?.equals.toLowerCase();
            return Promise.resolve(
              customersStore.find((c) => c.name.toLowerCase() === target) ??
                null
            );
          }
        ),
        findUnique: jest.fn(
          ({
            where,
            include,
          }: {
            where: { id: string };
            include?: { transactions?: unknown };
          }) => {
            const found =
              customersStore.find((c) => c.id === where.id) ?? null;
            if (!found || !include?.transactions) {
              return Promise.resolve(found);
            }
            return Promise.resolve({
              ...found,
              transactions: transactionsStore.filter(
                (t) => t.customerId === found.id && t.deletedAt === null
              ),
            });
          }
        ),
        create: jest.fn(
          ({ data }: { data: { name: string; phone: string | null } }) => {
            const record = {
              id: `cust-${customersStore.length + 1}`,
              name: data.name,
              phone: data.phone,
              createdAt: new Date('2026-11-27T00:00:00.000Z'),
            };
            customersStore.push(record);
            return Promise.resolve(record);
          }
        ),
      },
      supplier: {
        findFirst: jest.fn(
          ({
            where,
          }: {
            where: { name?: { equals: string } };
          }) => {
            const target = where.name?.equals.toLowerCase();
            return Promise.resolve(
              suppliersStore.find((s) => s.name.toLowerCase() === target) ??
                null
            );
          }
        ),
        findUnique: jest.fn(
          ({
            where,
            include,
          }: {
            where: { id: string };
            include?: { transactions?: unknown };
          }) => {
            const found =
              suppliersStore.find((s) => s.id === where.id) ?? null;
            if (!found || !include?.transactions) {
              return Promise.resolve(found);
            }
            return Promise.resolve({
              ...found,
              transactions: transactionsStore.filter(
                (t) => t.supplierId === found.id && t.deletedAt === null
              ),
            });
          }
        ),
        create: jest.fn(
          ({ data }: { data: { name: string; phone: string | null } }) => {
            const record = {
              id: `sup-${suppliersStore.length + 1}`,
              name: data.name,
              phone: data.phone,
              createdAt: new Date('2026-11-27T00:00:00.000Z'),
            };
            suppliersStore.push(record);
            return Promise.resolve(record);
          }
        ),
      },
      transaction: {
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          const now = new Date('2026-11-27T00:00:00.000Z');
          const record = {
            id: `tx-${transactionsStore.length + 1}`,
            type: data['type'] as TransactionType,
            date: data['date'] as Date,
            amount: data['amount'] as string,
            amountPaid: data['amountPaid'] as string,
            categoryId: (data['categoryId'] as string | null) ?? null,
            customerId: (data['customerId'] as string | null) ?? null,
            supplierId: (data['supplierId'] as string | null) ?? null,
            itemName: (data['itemName'] as string | null) ?? null,
            quantity: (data['quantity'] as string | null) ?? null,
            unit: (data['unit'] as string | null) ?? null,
            rawText: data['rawText'] as string,
            notes: (data['notes'] as string | null) ?? null,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          };
          transactionsStore.push(record);
          return Promise.resolve(record);
        }),
        findMany: jest.fn(() => Promise.resolve([...transactionsStore])),
        count: jest.fn(() => Promise.resolve(transactionsStore.length)),
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [EntriesController],
      providers: [
        EntriesService,
        CustomersService,
        SuppliersService,
        TransactionsService,
        LlmService,
        PartyMatcherService,
        { provide: LLM_FETCH, useValue: jest.fn() },
        {
          provide: CategoriesService,
          useValue: { findAll: jest.fn().mockResolvedValue(ACTIVE_CATEGORIES) },
        },
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    controller = moduleRef.get(EntriesController);
    customersService = moduleRef.get(CustomersService);
    suppliersService = moduleRef.get(SuppliersService);
    transactionsService = moduleRef.get(TransactionsService);
  });

  it('rejects invalid confirm payloads', async () => {
    await expect(controller.confirm({})).rejects.toThrow(BadRequestException);
    await expect(
      controller.confirm({
        type: TransactionType.EXPENSE,
        amount: 0,
        amountPaid: 0,
        categoryId: CATEGORY_ID_BY_NAME['Wood'],
        date: '2026-11-27',
        rawText: 'wood',
        needsClarification: true,
        clarificationQuestions: ['How much?'],
      })
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a new customer when createNewCustomer is true, saves the sale, appears in /transactions, and updates balance', async () => {
    const saved = await controller.confirm({
      type: TransactionType.SALE,
      amount: 45000,
      amountPaid: 20000,
      quantity: 20,
      unit: 'sheets',
      customerName: 'Ravi K',
      createNewCustomer: true,
      date: '2026-11-27',
      rawText: 'sold 20 sheets to Ravi 45000 paid 20000',
      needsClarification: false,
      clarificationQuestions: [],
      notes: 'Edited customer name to Ravi K',
    });

    expect(saved.customerId).toBe('cust-1');
    expect(saved.amount).toBe(45000);
    expect(saved.amountPaid).toBe(20000);
    expect(saved.notes).toBe('Edited customer name to Ravi K');

    const listed = await transactionsService.findAll({ page: 1, limit: 20 });
    expect(listed.total).toBe(1);
    expect(listed.data[0].id).toBe(saved.id);

    const ledger = await customersService.findOne('cust-1');
    expect(ledger.customer.name).toBe('Ravi K');
    expect(ledger.customer.balance).toBe(25000);

    // Subsequent payment reduces customer balance
    await controller.confirm({
      type: TransactionType.PAYMENT_RECEIVED,
      amount: 20000,
      amountPaid: 20000,
      customerId: 'cust-1',
      customerName: 'Ravi K',
      date: '2026-11-27',
      rawText: 'Ravi K paid 20000',
      needsClarification: false,
      clarificationQuestions: [],
    });

    const updatedLedger = await customersService.findOne('cust-1');
    expect(updatedLedger.customer.balance).toBe(5000);
    expect(customersStore).toHaveLength(1);
  });

  it('creates a new supplier when createNewSupplier is true, saves the expense, and updates supplier balance', async () => {
    const saved = await controller.confirm({
      type: TransactionType.EXPENSE,
      amount: 60000,
      amountPaid: 10000,
      categoryId: CATEGORY_ID_BY_NAME['Veneer'],
      itemName: 'veneer',
      supplierName: 'Suresh Timbers',
      createNewSupplier: true,
      date: '2026-11-27',
      rawText: 'bought veneer from Suresh 60000 paid 10000',
      needsClarification: false,
      clarificationQuestions: [],
    });

    expect(saved.supplierId).toBe('sup-1');
    const supplierLedger = await suppliersService.findOne('sup-1');
    expect(supplierLedger.supplier.name).toBe('Suresh Timbers');
    expect(supplierLedger.supplier.balance).toBe(50000);

    await controller.confirm({
      type: TransactionType.PAYMENT_MADE,
      amount: 25000,
      amountPaid: 25000,
      supplierId: 'sup-1',
      supplierName: 'Suresh Timbers',
      date: '2026-11-27',
      rawText: 'paid Suresh Timbers 25000',
      needsClarification: false,
      clarificationQuestions: [],
    });

    const updatedLedger = await suppliersService.findOne('sup-1');
    expect(updatedLedger.supplier.balance).toBe(25000);
  });

  it('rejects conflicting partyId + createNew flags and missing party names without creating records', async () => {
    await expect(
      controller.confirm({
        type: TransactionType.SALE,
        amount: 10000,
        amountPaid: 10000,
        customerId: 'cust-1',
        customerName: 'Ravi',
        createNewCustomer: true,
        date: '2026-11-27',
        rawText: 'sold to Ravi 10000',
        needsClarification: false,
        clarificationQuestions: [],
      })
    ).rejects.toThrow(BadRequestException);

    await expect(
      controller.confirm({
        type: TransactionType.SALE,
        amount: 10000,
        amountPaid: 10000,
        createNewCustomer: true,
        date: '2026-11-27',
        rawText: 'sold 10000',
        needsClarification: false,
        clarificationQuestions: [],
      })
    ).rejects.toThrow(BadRequestException);

    await expect(
      controller.confirm({
        type: TransactionType.EXPENSE,
        amount: 10000,
        amountPaid: 20000,
        categoryId: CATEGORY_ID_BY_NAME['Wood'],
        createNewSupplier: true,
        supplierName: 'Test Supplier',
        date: '2026-11-27',
        rawText: 'wood 10000 paid 20000',
        needsClarification: false,
        clarificationQuestions: [],
      })
    ).rejects.toThrow(BadRequestException);

    expect(customersStore).toHaveLength(0);
    expect(suppliersStore).toHaveLength(0);
    expect(transactionsStore).toHaveLength(0);
  });
});
