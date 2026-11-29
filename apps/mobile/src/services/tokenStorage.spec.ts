const mockSecureStore: Record<string, string> = {};

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore[key] ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore[key] = value;
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    delete mockSecureStore[key];
  }),
}));

import * as SecureStore from 'expo-secure-store';
import { tokenStorage } from './tokenStorage';

describe('tokenStorage', () => {
  beforeEach(() => {
    for (const key of Object.keys(mockSecureStore)) {
      delete mockSecureStore[key];
    }
    jest.clearAllMocks();
  });

  it('stores, reads, and clears the auth token and user via SecureStore', async () => {
    await tokenStorage.setToken('jwt-abc');
    await tokenStorage.setUser({ id: 'u1', email: 'owner@plywood.local' });

    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(2);
    expect(await tokenStorage.getToken()).toBe('jwt-abc');
    expect(await tokenStorage.getUser()).toEqual({ id: 'u1', email: 'owner@plywood.local' });

    await tokenStorage.clearAll();
    expect(await tokenStorage.getToken()).toBeNull();
    expect(await tokenStorage.getUser()).toBeNull();
  });
});
