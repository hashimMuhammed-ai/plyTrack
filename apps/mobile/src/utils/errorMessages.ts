import { ApiError } from '../services/apiClient';

export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error)) {
    const apiErr = error as ApiError;
    if (apiErr.message.toLowerCase().includes('timed out')) {
      return apiErr.message;
    }
    return 'No internet connection or server unreachable. Please check your connection and try again.';
  }

  if (error instanceof ApiError) {
    return error.message || fallback;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}
