jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import { TransactionType } from '@plywood/shared-types';
import { setAuthToken } from './apiClient';
import {
  buildTransactionsQuery,
  deleteTransaction,
  fetchCustomers,
  fetchSuppliers,
  fetchTransaction,
  fetchTransactions,
  updateTransaction,
} from './transactionsApi';

describe('transactionsApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAuthToken('jwt-test');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds query string with filters and pagination', () => {
    const qs = buildTransactionsQuery({
      type: TransactionType.EXPENSE,
      categoryId: 'cat-1',
      from: '2026-11-01',
      to: '2026-11-28',
      page: 2,
      limit: 15,
    });
    expect(qs).toBe(
      'type=EXPENSE&categoryId=cat-1&from=2026-11-01&to=2026-11-28&page=2&limit=15'
    );
  });

  it('calls GET /transactions with built query', async () => {
    const page = { data: [], total: 0, page: 1, limit: 20, totalPages: 1 };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(page),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchTransactions({ type: TransactionType.SALE, page: 1 });
    expect(result).toEqual(page);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/transactions?type=SALE&page=1&limit=20',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('calls GET /transactions/:id', async () => {
    const tx = { id: 'tx-1', type: TransactionType.EXPENSE, amount: 5000 };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(tx),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchTransaction('tx-1');
    expect(result).toEqual(tx);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/transactions/tx-1',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('calls PATCH /transactions/:id with update payload', async () => {
    const updated = { id: 'tx-1', amount: 6000 };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(updated),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await updateTransaction('tx-1', { amount: 6000, notes: 'Updated' });
    expect(result).toEqual(updated);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/transactions/tx-1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ amount: 6000, notes: 'Updated' }),
      })
    );
  });

  it('calls DELETE /transactions/:id', async () => {
    const deleted = { id: 'tx-1', deletedAt: '2026-11-28T12:00:00.000Z' };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(deleted),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await deleteTransaction('tx-1');
    expect(result).toEqual(deleted);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/transactions/tx-1',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('calls GET /customers and GET /suppliers', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await fetchCustomers();
    await fetchSuppliers();

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'http://localhost:3000/api/customers',
      expect.objectContaining({ method: 'GET' })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://localhost:3000/api/suppliers',
      expect.objectContaining({ method: 'GET' })
    );
  });
});
