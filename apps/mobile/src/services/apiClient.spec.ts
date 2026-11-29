jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import {
  api,
  ApiError,
  setAuthToken,
  setOnUnauthorized,
} from './apiClient';

describe('apiClient', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAuthToken(null);
    setOnUnauthorized(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('attaches Authorization header when token is set', async () => {
    setAuthToken('jwt-123');
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify([{ id: '1', name: 'Wood' }]),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await api.get<Array<{ id: string; name: string }>>('/categories');

    expect(result).toEqual([{ id: '1', name: 'Wood' }]);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:3000/api/categories',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer jwt-123',
        }),
      })
    );
  });

  it('omits Authorization header when skipAuth is true', async () => {
    setAuthToken('jwt-123');
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ accessToken: 'new-token' }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await api.post('/auth/login', { email: 'a@b.com', password: 'pw' }, { skipAuth: true });

    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Authorization']).toBeUndefined();
  });

  it('calls onUnauthorized and throws ApiError on 401', async () => {
    setAuthToken('expired');
    const onUnauthorized = jest.fn();
    setOnUnauthorized(onUnauthorized);

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Unauthorized' }),
    }) as unknown as typeof fetch;

    await expect(api.get('/categories')).rejects.toThrow(ApiError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('throws ApiError with status 0 on network failure', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError('Network request failed')) as unknown as typeof fetch;

    await expect(api.get('/categories')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      message: 'Unable to reach server: Network request failed',
    });
  });

  it('throws ApiError with status 0 when request times out', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    global.fetch = jest.fn().mockRejectedValue(abortErr) as unknown as typeof fetch;

    await expect(api.get('/categories')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      message: 'Request timed out. Please check your connection and try again.',
    });
  });
});
