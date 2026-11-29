jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

import { ApiError } from '../services/apiClient';
import { getErrorMessage, isNetworkError } from './errorMessages';

describe('errorMessages', () => {
  it('identifies status 0 ApiError as a network error', () => {
    expect(isNetworkError(new ApiError(0, 'Unable to reach server'))).toBe(true);
    expect(isNetworkError(new ApiError(502, 'Bad Gateway'))).toBe(false);
    expect(isNetworkError(new Error('Other'))).toBe(false);
  });

  it('returns friendly connection message for network errors', () => {
    const err = new ApiError(0, 'Unable to reach server: Network request failed');
    expect(getErrorMessage(err, 'Fallback')).toBe(
      'No internet connection or server unreachable. Please check your connection and try again.'
    );
  });

  it('preserves timeout message for timed out requests', () => {
    const err = new ApiError(
      0,
      'Request timed out. Please check your connection and try again.'
    );
    expect(getErrorMessage(err, 'Fallback')).toBe(
      'Request timed out. Please check your connection and try again.'
    );
  });

  it('returns server message for non-network ApiError and fallback for unknown errors', () => {
    expect(getErrorMessage(new ApiError(502, 'LLM unavailable'), 'Fallback')).toBe(
      'LLM unavailable'
    );
    expect(getErrorMessage(new Error('Boom'), 'Fallback')).toBe('Boom');
    expect(getErrorMessage(null, 'Fallback')).toBe('Fallback');
  });
});
