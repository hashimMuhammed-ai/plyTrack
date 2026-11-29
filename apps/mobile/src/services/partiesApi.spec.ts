jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import { setAuthToken } from './apiClient';
import {
  createCustomer,
  createSupplier,
  fetchCustomerLedger,
  fetchCustomersList,
  fetchSupplierLedger,
  fetchSuppliersList,
  updateCustomer,
  updateSupplier,
} from './partiesApi';

describe('partiesApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAuthToken('jwt-test');
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('fetches customers list with optional search query', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await fetchCustomersList('Ravi');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/customers?q=Ravi',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('fetches customer ledger by id', async () => {
    const ledger = {
      customer: { id: 'c1', name: 'Ravi K', balance: 25000, createdAt: '' },
      transactions: [],
    };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(ledger),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const res = await fetchCustomerLedger('c1');
    expect(res).toEqual(ledger);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/customers/c1',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('creates and updates customer', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 'c1', name: 'Ravi K', balance: 0 }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await createCustomer({ name: 'Ravi K', phone: '9876543210' });
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'http://localhost:3000/api/customers',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'Ravi K', phone: '9876543210' }),
      })
    );

    await updateCustomer('c1', { name: 'Ravi Kumar' });
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://localhost:3000/api/customers/c1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Ravi Kumar' }),
      })
    );
  });

  it('fetches, creates, and updates suppliers and supplier ledger', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([]),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await fetchSuppliersList();
    await fetchSupplierLedger('s1');
    await createSupplier({ name: 'Suresh' });
    await updateSupplier('s1', { phone: '9999999999' });

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'http://localhost:3000/api/suppliers',
      expect.objectContaining({ method: 'GET' })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://localhost:3000/api/suppliers/s1',
      expect.objectContaining({ method: 'GET' })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      'http://localhost:3000/api/suppliers',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'Suresh' }),
      })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      4,
      'http://localhost:3000/api/suppliers/s1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ phone: '9999999999' }),
      })
    );
  });
});
