import { Test } from '@nestjs/testing';
import { ParsedEntry, TransactionType } from '@plywood/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { matchPartyName, PartyMatcherService } from './party-matcher.service';

function makeDraft(overrides: Partial<ParsedEntry> = {}): ParsedEntry {
  return {
    type: TransactionType.SALE,
    amount: 45000,
    amountPaid: 45000,
    date: '2026-11-26',
    rawText: 'sold 20 sheets to Ravi 45000',
    needsClarification: false,
    clarificationQuestions: [],
    ...overrides,
  };
}

describe('PartyMatcherService', () => {
  let service: PartyMatcherService;
  let customers: Array<{ id: string; name: string }>;
  let suppliers: Array<{ id: string; name: string }>;

  beforeEach(async () => {
    customers = [
      { id: 'cust-1', name: 'Ravi K' },
      { id: 'cust-2', name: 'Anil Kumar' },
      { id: 'cust-3', name: 'Anil Sharma' },
    ];
    suppliers = [
      { id: 'sup-1', name: 'Suresh Timbers' },
      { id: 'sup-2', name: 'Kerala Veneers' },
    ];

    const prismaMock = {
      customer: {
        findMany: jest.fn(() => Promise.resolve(customers)),
      },
      supplier: {
        findMany: jest.fn(() => Promise.resolve(suppliers)),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        PartyMatcherService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = moduleRef.get(PartyMatcherService);
  });

  it('produces a clarification question when "Ravi" matches existing "Ravi K" (never silently merges)', async () => {
    const result = await service.matchDraftParties(
      makeDraft({ customerName: 'Ravi' })
    );

    expect(result.customerMatches).toEqual([{ id: 'cust-1', name: 'Ravi K' }]);
    expect(result.needsClarification).toBe(true);
    expect(result.clarificationQuestions).toEqual([
      'Did you mean Ravi K, or is this a new customer?',
    ]);
  });

  it('resolves an exact case-insensitive match without clarification', async () => {
    const result = await service.matchDraftParties(
      makeDraft({ customerName: '  ravi k  ' })
    );

    expect(result.customerMatches).toEqual([{ id: 'cust-1', name: 'Ravi K' }]);
    expect(result.needsClarification).toBe(false);
    expect(result.clarificationQuestions).toEqual([]);
  });

  it('asks for clarification when multiple records match', async () => {
    const result = await service.matchDraftParties(
      makeDraft({ customerName: 'Anil' })
    );

    expect(result.customerMatches).toEqual([
      { id: 'cust-2', name: 'Anil Kumar' },
      { id: 'cust-3', name: 'Anil Sharma' },
    ]);
    expect(result.needsClarification).toBe(true);
    expect(result.clarificationQuestions[0]).toContain('Anil Kumar');
    expect(result.clarificationQuestions[0]).toContain('Anil Sharma');
  });

  it('asks for clarification when a party name is completely new', async () => {
    const result = await service.matchDraftParties(
      makeDraft({
        type: TransactionType.EXPENSE,
        supplierName: 'Meera Plywood',
        rawText: 'bought veneer from Meera Plywood 60000',
      })
    );

    expect(result.supplierMatches).toEqual([]);
    expect(result.needsClarification).toBe(true);
    expect(result.clarificationQuestions).toEqual([
      'No existing supplier matches "Meera Plywood". Is this a new supplier?',
    ]);
  });

  it('preserves existing clarification questions from the LLM', async () => {
    const result = await service.matchDraftParties(
      makeDraft({
        amount: 0,
        amountPaid: 0,
        customerName: 'Ravi',
        needsClarification: true,
        clarificationQuestions: ['What is the total sale amount?'],
      })
    );

    expect(result.needsClarification).toBe(true);
    expect(result.clarificationQuestions).toEqual([
      'What is the total sale amount?',
      'Did you mean Ravi K, or is this a new customer?',
    ]);
  });

  it('leaves matches undefined when no customer or supplier name is present', async () => {
    const result = await service.matchDraftParties(
      makeDraft({
        type: TransactionType.EXPENSE,
        categoryId: 'cat-1',
        rawText: 'labour 8000',
      })
    );

    expect(result.customerMatches).toBeUndefined();
    expect(result.supplierMatches).toBeUndefined();
    expect(result.needsClarification).toBe(false);
  });

  it('handles fuzzy typos in matchPartyName', () => {
    const res = matchPartyName(
      'Sures Timber',
      [{ id: 'sup-1', name: 'Suresh Timbers' }],
      'supplier'
    );
    expect(res.matches).toEqual([{ id: 'sup-1', name: 'Suresh Timbers' }]);
    expect(res.needsClarification).toBe(true);
    expect(res.question).toBe(
      'Did you mean Suresh Timbers, or is this a new supplier?'
    );
  });
});
