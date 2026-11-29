jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import { ApiError } from './apiClient';
import { loginWithCredentials } from './authApi';

describe('loginWithCredentials', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('returns accessToken and user on valid credentials', async () => {
    const payload = {
      accessToken: 'jwt-token-abc',
      user: { id: 'user-1', email: 'owner@plywood.local' },
    };

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(payload),
    }) as unknown as typeof fetch;

    const result = await loginWithCredentials('owner@plywood.local', 'secret123');
    expect(result).toEqual(payload);
  });

  it('throws ApiError with backend message on wrong credentials', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Invalid email or password' }),
    }) as unknown as typeof fetch;

    await expect(
      loginWithCredentials('owner@plywood.local', 'wrong')
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Invalid email or password',
    });
  });
});
