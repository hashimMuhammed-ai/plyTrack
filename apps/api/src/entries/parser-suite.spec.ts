import { Test } from '@nestjs/testing';
import {
  DEFAULT_CATEGORIES,
  ParsedEntry,
  PartyMatch,
  TransactionType,
} from '@plywood/shared-types';
import { CategoriesService } from '../categories/categories.service';
import { CustomersService } from '../customers/customers.service';
import { PrismaService } from '../prisma/prisma.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import { TransactionsService } from '../transactions/transactions.service';
import { EntriesService } from './entries.service';
import { LLM_FETCH, LlmService } from './llm.service';
import { getTodayKolkataIso, normalizeAmount } from './normalization.util';
import { PartyMatcherService } from './party-matcher.service';

interface ParserTestCase {
  id: number;
  sentence: string;
  description: string;
  /** Simulated Gemini JSON response for offline/CI runs. */
  mockModelOutput: Record<string, unknown>;
  expected: {
    type: TransactionType;
    amount: number;
    amountPaid: number;
    categoryName?: string;
    quantity?: number;
    unit?: string;
    customerName?: string;
    supplierName?: string;
    customerMatches?: PartyMatch[];
    supplierMatches?: PartyMatch[];
    needsClarification: boolean;
  };
}

const ACTIVE_CATEGORIES = DEFAULT_CATEGORIES.map((name, idx) => ({
  id: `cat-${idx + 1}`,
  name,
  isActive: true,
}));

const CATEGORY_ID_BY_NAME = Object.fromEntries(
  ACTIVE_CATEGORIES.map((c) => [c.name, c.id])
);

const EXISTING_CUSTOMERS: PartyMatch[] = [
  { id: 'cust-1', name: 'Ravi K' },
  { id: 'cust-2', name: 'Anil Kumar' },
  { id: 'cust-3', name: 'Anil Sharma' },
  { id: 'cust-4', name: 'Meera Interiors' },
];

const EXISTING_SUPPLIERS: PartyMatch[] = [
  { id: 'sup-1', name: 'Suresh Timbers' },
  { id: 'sup-2', name: 'Kerala Veneers' },
  { id: 'sup-3', name: 'Bharat Adhesives' },
];

const TODAY_ISO = getTodayKolkataIso();

const PARSER_TEST_CASES: ParserTestCase[] = [
  {
    id: 1,
    sentence: 'wood buyed 100000',
    description: 'typo "buyed" -> EXPENSE Wood fully paid',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 100000,
      amountPaid: 100000,
      categoryName: 'Wood',
      itemName: 'wood',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      categoryName: 'Wood',
      needsClarification: false,
    },
  },
  {
    id: 2,
    sentence: 'labour 8000',
    description: 'simple labour expense',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 8000,
      amountPaid: 8000,
      categoryName: 'Labour',
      itemName: 'labour',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 8000,
      amountPaid: 8000,
      categoryName: 'Labour',
      needsClarification: false,
    },
  },
  {
    id: 3,
    sentence: 'transprot charge 3500',
    description: 'typo "transprot" -> EXPENSE Transport',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 3500,
      amountPaid: 3500,
      categoryName: 'Transport',
      itemName: 'transport charge',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 3500,
      amountPaid: 3500,
      categoryName: 'Transport',
      needsClarification: false,
    },
  },
  {
    id: 4,
    sentence: 'sold 20 shets to Meera Interiors 45000',
    description: 'typo "shets" -> SALE to exact existing customer',
    mockModelOutput: {
      type: 'SALE',
      amount: 45000,
      amountPaid: 45000,
      categoryName: null,
      itemName: null,
      quantity: 20,
      unit: 'sheets',
      customerName: 'Meera Interiors',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.SALE,
      amount: 45000,
      amountPaid: 45000,
      quantity: 20,
      unit: 'sheets',
      customerName: 'Meera Interiors',
      customerMatches: [{ id: 'cust-4', name: 'Meera Interiors' }],
      needsClarification: false,
    },
  },
  {
    id: 5,
    sentence: 'sold 20 sheets to Ravi K 45000 paid 20000',
    description: 'partial payment sale with exact customer match',
    mockModelOutput: {
      type: 'SALE',
      amount: 45000,
      amountPaid: 20000,
      categoryName: null,
      itemName: null,
      quantity: 20,
      unit: 'sheets',
      customerName: 'Ravi K',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.SALE,
      amount: 45000,
      amountPaid: 20000,
      quantity: 20,
      unit: 'sheets',
      customerName: 'Ravi K',
      customerMatches: [{ id: 'cust-1', name: 'Ravi K' }],
      needsClarification: false,
    },
  },
  {
    id: 6,
    sentence: 'bought venier from Suresh Timbers 60000 paid 10000',
    description: 'typo "venier" -> EXPENSE Veneer partial payment to supplier',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 60000,
      amountPaid: 10000,
      categoryName: 'Veneer',
      itemName: 'veneer',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: 'Suresh Timbers',
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 60000,
      amountPaid: 10000,
      categoryName: 'Veneer',
      supplierName: 'Suresh Timbers',
      supplierMatches: [{ id: 'sup-1', name: 'Suresh Timbers' }],
      needsClarification: false,
    },
  },
  {
    id: 7,
    sentence: 'Ravi K payed 20000',
    description: 'typo "payed" -> PAYMENT_RECEIVED from exact customer',
    mockModelOutput: {
      type: 'PAYMENT_RECEIVED',
      amount: 20000,
      amountPaid: 20000,
      categoryName: null,
      itemName: null,
      quantity: null,
      unit: null,
      customerName: 'Ravi K',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.PAYMENT_RECEIVED,
      amount: 20000,
      amountPaid: 20000,
      customerName: 'Ravi K',
      customerMatches: [{ id: 'cust-1', name: 'Ravi K' }],
      needsClarification: false,
    },
  },
  {
    id: 8,
    sentence: 'paid Suresh Timbers 25000',
    description: 'PAYMENT_MADE to exact supplier',
    mockModelOutput: {
      type: 'PAYMENT_MADE',
      amount: 25000,
      amountPaid: 25000,
      categoryName: null,
      itemName: null,
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: 'Suresh Timbers',
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.PAYMENT_MADE,
      amount: 25000,
      amountPaid: 25000,
      supplierName: 'Suresh Timbers',
      supplierMatches: [{ id: 'sup-1', name: 'Suresh Timbers' }],
      needsClarification: false,
    },
  },
  {
    id: 9,
    sentence: '1 lakh for wood',
    description: 'Indian shorthand "1 lakh" -> 100000',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: normalizeAmount('1 lakh'),
      amountPaid: normalizeAmount('1 lakh'),
      categoryName: 'Wood',
      itemName: 'wood',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      categoryName: 'Wood',
      needsClarification: false,
    },
  },
  {
    id: 10,
    sentence: 'wood 1L',
    description: 'Indian shorthand "1L" -> 100000',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: normalizeAmount('1L'),
      amountPaid: normalizeAmount('1L'),
      categoryName: 'Wood',
      itemName: 'wood',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      categoryName: 'Wood',
      needsClarification: false,
    },
  },
  {
    id: 11,
    sentence: 'glue and fevicol from Bharat Adhesives 15k pnding',
    description: 'typo "pnding" + "15k" -> EXPENSE Glue & Chemicals unpaid',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: normalizeAmount('15k'),
      amountPaid: 0,
      categoryName: 'Glue & Chemicals',
      itemName: 'glue and fevicol',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: 'Bharat Adhesives',
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 15000,
      amountPaid: 0,
      categoryName: 'Glue & Chemicals',
      supplierName: 'Bharat Adhesives',
      supplierMatches: [{ id: 'sup-3', name: 'Bharat Adhesives' }],
      needsClarification: false,
    },
  },
  {
    id: 12,
    sentence: 'electricty bill ₹12,500',
    description: 'typo "electricty" + ₹ + commas -> EXPENSE Electricity',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: normalizeAmount('₹12,500'),
      amountPaid: normalizeAmount('₹12,500'),
      categoryName: 'Electricity',
      itemName: 'electricity bill',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 12500,
      amountPaid: 12500,
      categoryName: 'Electricity',
      needsClarification: false,
    },
  },
  {
    id: 13,
    sentence: 'godown rent 25,000 yesterday',
    description: 'EXPENSE Rent with relative date "yesterday"',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: normalizeAmount('25,000'),
      amountPaid: normalizeAmount('25,000'),
      categoryName: 'Rent',
      itemName: 'godown rent',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: 'yesterday',
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 25000,
      amountPaid: 25000,
      categoryName: 'Rent',
      needsClarification: false,
    },
  },
  {
    id: 14,
    sentence: 'diesel fuel 4200',
    description: 'EXPENSE Fuel',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 4200,
      amountPaid: 4200,
      categoryName: 'Fuel',
      itemName: 'diesel fuel',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 4200,
      amountPaid: 4200,
      categoryName: 'Fuel',
      needsClarification: false,
    },
  },
  {
    id: 15,
    sentence: 'machine blade repair maintenance 6500',
    description: 'EXPENSE Maintenance',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 6500,
      amountPaid: 6500,
      categoryName: 'Maintenance',
      itemName: 'machine blade repair',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 6500,
      amountPaid: 6500,
      categoryName: 'Maintenance',
      needsClarification: false,
    },
  },
  {
    id: 16,
    sentence: 'staff salry 1,00,000',
    description: 'typo "salry" + Indian comma grouping -> EXPENSE Salary',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: normalizeAmount('1,00,000'),
      amountPaid: normalizeAmount('1,00,000'),
      categoryName: 'Salary',
      itemName: 'staff salary',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      categoryName: 'Salary',
      needsClarification: false,
    },
  },
  {
    id: 17,
    sentence: 'sold 50 cft plywood to Ravi 80000 pending',
    description: 'fuzzy customer "Ravi" + "pending" -> needsClarification=true',
    mockModelOutput: {
      type: 'SALE',
      amount: 80000,
      amountPaid: 0,
      categoryName: null,
      itemName: 'plywood',
      quantity: 50,
      unit: 'cft',
      customerName: 'Ravi',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.SALE,
      amount: 80000,
      amountPaid: 0,
      quantity: 50,
      unit: 'cft',
      customerName: 'Ravi',
      customerMatches: [{ id: 'cust-1', name: 'Ravi K' }],
      needsClarification: true,
    },
  },
  {
    id: 18,
    sentence: 'recieved 30000 from Anil',
    description: 'typo "recieved" + ambiguous "Anil" -> multiple customerMatches + clarification',
    mockModelOutput: {
      type: 'PAYMENT_RECEIVED',
      amount: 30000,
      amountPaid: 30000,
      categoryName: null,
      itemName: null,
      quantity: null,
      unit: null,
      customerName: 'Anil',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.PAYMENT_RECEIVED,
      amount: 30000,
      amountPaid: 30000,
      customerName: 'Anil',
      customerMatches: [
        { id: 'cust-2', name: 'Anil Kumar' },
        { id: 'cust-3', name: 'Anil Sharma' },
      ],
      needsClarification: true,
    },
  },
  {
    id: 19,
    sentence: 'bought veneer from New Star Ply 40000 on credit',
    description: 'new supplier + "on credit" -> empty supplierMatches + clarification',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 40000,
      amountPaid: 0,
      categoryName: 'Veneer',
      itemName: 'veneer',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: 'New Star Ply',
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 40000,
      amountPaid: 0,
      categoryName: 'Veneer',
      supplierName: 'New Star Ply',
      supplierMatches: [],
      needsClarification: true,
    },
  },
  {
    id: 20,
    sentence: 'sold plywood to Meera Interiors',
    description: 'missing amount -> needsClarification=true',
    mockModelOutput: {
      type: 'SALE',
      amount: 0,
      amountPaid: 0,
      categoryName: null,
      itemName: 'plywood',
      quantity: null,
      unit: null,
      customerName: 'Meera Interiors',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: true,
      clarificationQuestions: ['What is the total sale amount?'],
    },
    expected: {
      type: TransactionType.SALE,
      amount: 0,
      amountPaid: 0,
      customerName: 'Meera Interiors',
      customerMatches: [{ id: 'cust-4', name: 'Meera Interiors' }],
      needsClarification: true,
    },
  },
  {
    id: 21,
    sentence: 'office tea snacks 750',
    description: 'uncategorized misc expense -> Other + needsClarification=true',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 750,
      amountPaid: 750,
      categoryName: 'Other',
      itemName: 'office tea snacks',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: true,
      clarificationQuestions: ['Confirm category "Other" for office tea snacks?'],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 750,
      amountPaid: 750,
      categoryName: 'Other',
      needsClarification: true,
    },
  },
  {
    id: 22,
    sentence: 'labr wage 12000 balance',
    description: 'typo "labr" + "balance" -> EXPENSE Labour unpaid',
    mockModelOutput: {
      type: 'EXPENSE',
      amount: 12000,
      amountPaid: 0,
      categoryName: 'Labour',
      itemName: 'labour wage',
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.EXPENSE,
      amount: 12000,
      amountPaid: 0,
      categoryName: 'Labour',
      needsClarification: false,
    },
  },
  {
    id: 23,
    sentence: 'payed Kerala Veneers 50k',
    description: 'typo "payed" + "50k" -> PAYMENT_MADE to exact supplier',
    mockModelOutput: {
      type: 'PAYMENT_MADE',
      amount: normalizeAmount('50k'),
      amountPaid: normalizeAmount('50k'),
      categoryName: null,
      itemName: null,
      quantity: null,
      unit: null,
      customerName: null,
      supplierName: 'Kerala Veneers',
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.PAYMENT_MADE,
      amount: 50000,
      amountPaid: 50000,
      supplierName: 'Kerala Veneers',
      supplierMatches: [{ id: 'sup-2', name: 'Kerala Veneers' }],
      needsClarification: false,
    },
  },
  {
    id: 24,
    sentence: 'sold 15 sheets to Ravi K 30000 due later',
    description: '"due later" -> SALE with amountPaid=0',
    mockModelOutput: {
      type: 'SALE',
      amount: 30000,
      amountPaid: 0,
      categoryName: null,
      itemName: null,
      quantity: 15,
      unit: 'sheets',
      customerName: 'Ravi K',
      supplierName: null,
      date: TODAY_ISO,
      needsClarification: false,
      clarificationQuestions: [],
    },
    expected: {
      type: TransactionType.SALE,
      amount: 30000,
      amountPaid: 0,
      quantity: 15,
      unit: 'sheets',
      customerName: 'Ravi K',
      customerMatches: [{ id: 'cust-1', name: 'Ravi K' }],
      needsClarification: false,
    },
  },
];

describe('Parser test suite (24 example sentences)', () => {
  const originalApiKey = process.env['GEMINI_API_KEY'];
  const isLiveMode = process.env['RUN_LIVE_PARSER_SUITE'] === 'true';

  let entriesService: EntriesService;
  let fetchMock: jest.Mock;
  let passedCount = 0;

  beforeAll(async () => {
    if (!isLiveMode) {
      process.env['GEMINI_API_KEY'] = 'test-gemini-key';
    }

    fetchMock = jest.fn();

    const prismaMock = {
      customer: {
        findMany: jest.fn().mockResolvedValue(EXISTING_CUSTOMERS),
      },
      supplier: {
        findMany: jest.fn().mockResolvedValue(EXISTING_SUPPLIERS),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        EntriesService,
        LlmService,
        PartyMatcherService,
        {
          provide: LLM_FETCH,
          useValue: isLiveMode ? globalThis.fetch : fetchMock,
        },
        {
          provide: CategoriesService,
          useValue: { findAll: jest.fn().mockResolvedValue(ACTIVE_CATEGORIES) },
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

    entriesService = moduleRef.get(EntriesService);
  });

  afterAll(() => {
    const total = PARSER_TEST_CASES.length;
    const passRate = ((passedCount / total) * 100).toFixed(1);
    console.info(
      `[Parser Suite] Mode=${isLiveMode ? 'LIVE' : 'MOCK'} | Passed=${passedCount}/${total} (${passRate}%)`
    );

    if (originalApiKey === undefined) {
      delete process.env['GEMINI_API_KEY'];
    } else {
      process.env['GEMINI_API_KEY'] = originalApiKey;
    }
  });

  it('contains at least 20 example sentences', () => {
    expect(PARSER_TEST_CASES.length).toBeGreaterThanOrEqual(20);
  });

  it.each(PARSER_TEST_CASES)(
    '#$id "$sentence" ($description)',
    async (testCase) => {
      if (!isLiveMode) {
        fetchMock.mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: jest.fn().mockResolvedValue({
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify(testCase.mockModelOutput) }],
                },
              },
            ],
          }),
        } as unknown as Response);
      }

      const draft: ParsedEntry = await entriesService.parse(testCase.sentence);

      expect(draft.type).toBe(testCase.expected.type);
      expect(draft.amount).toBe(testCase.expected.amount);
      expect(draft.amountPaid).toBe(testCase.expected.amountPaid);
      expect(draft.rawText).toBe(testCase.sentence);
      expect(draft.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(draft.needsClarification).toBe(
        testCase.expected.needsClarification
      );

      if (testCase.expected.categoryName) {
        expect(draft.categoryId).toBe(
          CATEGORY_ID_BY_NAME[testCase.expected.categoryName]
        );
      }
      if (testCase.expected.quantity !== undefined) {
        expect(draft.quantity).toBe(testCase.expected.quantity);
      }
      if (testCase.expected.unit !== undefined) {
        expect(draft.unit).toBe(testCase.expected.unit);
      }
      if (testCase.expected.customerName !== undefined) {
        expect(draft.customerName).toBe(testCase.expected.customerName);
      }
      if (testCase.expected.supplierName !== undefined) {
        expect(draft.supplierName).toBe(testCase.expected.supplierName);
      }
      if (testCase.expected.customerMatches !== undefined) {
        expect(draft.customerMatches).toEqual(
          testCase.expected.customerMatches
        );
      }
      if (testCase.expected.supplierMatches !== undefined) {
        expect(draft.supplierMatches).toEqual(
          testCase.expected.supplierMatches
        );
      }
      if (testCase.expected.needsClarification) {
        expect(draft.clarificationQuestions.length).toBeGreaterThan(0);
      }

      passedCount += 1;
    }
  );
});
