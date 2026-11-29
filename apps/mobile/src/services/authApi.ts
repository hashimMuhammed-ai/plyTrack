import { api } from './apiClient';
import { StoredUser } from './tokenStorage';

export interface LoginResponse {
  accessToken: string;
  user: StoredUser;
}

export function loginWithCredentials(email: string, password: string): Promise<LoginResponse> {
  return api.post<LoginResponse>(
    '/auth/login',
    { email, password },
    { skipAuth: true }
  );
}
