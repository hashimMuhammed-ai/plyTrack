jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import { setAuthToken } from './apiClient';
import {
  createCategory,
  fetchCategoriesList,
  updateCategory,
} from './categoriesApi';

describe('categoriesApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAuthToken('jwt-cat-token');
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('fetches categories with includeInactive=true by default', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([{ id: 'c1', name: 'Wood', isActive: true }]),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await fetchCategoriesList();

    expect(result).toEqual([{ id: 'c1', name: 'Wood', isActive: true }]);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/categories?includeInactive=true',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('creates a category with trimmed name', async () => {
    const created = { id: 'c2', name: 'Packaging', isActive: true };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify(created),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await createCategory('  Packaging  ');

    expect(result).toEqual(created);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/categories',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'Packaging' }),
      })
    );
  });

  it('updates category name and active status', async () => {
    const updated = { id: 'c2', name: 'Packing', isActive: false };
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(updated),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await updateCategory('c2', {
      name: 'Packing',
      isActive: false,
    });

    expect(result).toEqual(updated);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/categories/c2',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Packing', isActive: false }),
      })
    );
  });
});
