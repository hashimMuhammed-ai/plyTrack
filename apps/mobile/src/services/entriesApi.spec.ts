jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import { TransactionType } from '@plywood/shared-types';
import { setAuthToken } from './apiClient';
import {
  confirmEntry,
  fetchCategories,
  fetchDailyReport,
  fetchRecentTransactions,
  getTodayISTDate,
  parseEntry,
} from './entriesApi';

describe('entriesApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAuthToken('jwt-test');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('computes today date in Asia/Kolkata (UTC+5:30)', () => {
    // 2026-11-28T20:00:00Z is 2026-11-29T01:30:00+05:30 in IST
    const utcLateEvening = new Date('2026-11-28T20:00:00.000Z');
    expect(getTodayISTDate(utcLateEvening)).toBe('2026-11-29');
  });

  it('calls POST /entries/parse with trimmed text', async () => {
    const draft = {
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      date: '2026-11-28',
      rawText: 'wood buyed 100000',
      needsClarification: false,
      clarificationQuestions: [],
    };

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(draft),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await parseEntry('  wood buyed 100000  ');
    expect(result).toEqual(draft);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/entries/parse',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ text: 'wood buyed 100000' }),
      })
    );
  });

  it('calls GET /reports/daily with date query param', async () => {
    const report = {
      date: '2026-11-28',
      totalSales: 45000,
      totalExpenses: 100000,
      profit: -55000,
      pendingToReceive: 0,
      pendingToPay: 0,
      transactions: [],
    };

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(report),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchDailyReport('2026-11-28');
    expect(result).toEqual(report);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/reports/daily?date=2026-11-28',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('calls GET /transactions with limit and page=1', async () => {
    const page = { data: [], total: 0, page: 1, limit: 10, totalPages: 0 };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(page),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchRecentTransactions(10);
    expect(result).toEqual(page);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/transactions?limit=10&page=1',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('calls POST /entries/confirm with confirmed payload', async () => {
    const payload = {
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      categoryId: 'cat-wood',
      date: '2026-11-28',
      rawText: 'wood buyed 100000',
      needsClarification: false,
      clarificationQuestions: [],
    };
    const saved = {
      ...payload,
      id: 'tx-1',
      createdAt: '2026-11-28T05:00:00.000Z',
      updatedAt: '2026-11-28T05:00:00.000Z',
    };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify(saved),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await confirmEntry(payload);
    expect(result).toEqual(saved);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/entries/confirm',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(payload),
      })
    );
  });

  it('calls GET /categories', async () => {
    const cats = [{ id: 'cat-1', name: 'Wood', isActive: true }];
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(cats),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchCategories();
    expect(result).toEqual(cats);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/categories',
      expect.objectContaining({ method: 'GET' })
    );
  });
});
