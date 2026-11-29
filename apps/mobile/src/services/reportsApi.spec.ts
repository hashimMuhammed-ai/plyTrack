const mockDownloadFileAsync = jest.fn();
const mockIsAvailableAsync = jest.fn();
const mockShareAsync = jest.fn();

jest.mock('../config/env', () => ({
  API_BASE_URL: 'http://localhost:3000/api',
}));

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache/' },
  File: jest.fn().mockImplementation((dir: string, name: string) => ({
    uri: `${dir}${name}`,
  })),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: (...args: unknown[]) => mockIsAvailableAsync(...args),
  shareAsync: (...args: unknown[]) => mockShareAsync(...args),
}));

import { File } from 'expo-file-system';
import { setAuthToken } from './apiClient';
import {
  exportReportPdf,
  fetchCategoryWiseReport,
  fetchDailyReport,
  fetchMonthlyReport,
} from './reportsApi';

describe('reportsApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAuthToken('jwt-report-token');
    (File as unknown as { downloadFileAsync: jest.Mock }).downloadFileAsync =
      mockDownloadFileAsync;
    mockDownloadFileAsync.mockReset();
    mockIsAvailableAsync.mockReset();
    mockShareAsync.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('fetches daily, monthly, and category-wise reports', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await fetchDailyReport('2026-11-28');
    await fetchMonthlyReport('2026-11');
    await fetchCategoryWiseReport('2026-11-01', '2026-11-30');

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      'http://localhost:3000/api/reports/daily?date=2026-11-28',
      expect.objectContaining({ method: 'GET' })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://localhost:3000/api/reports/monthly?month=2026-11',
      expect.objectContaining({ method: 'GET' })
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      'http://localhost:3000/api/reports/category-wise?from=2026-11-01&to=2026-11-30',
      expect.objectContaining({ method: 'GET' })
    );
  });

  it('downloads PDF with auth header and opens share sheet on native', async () => {
    mockDownloadFileAsync.mockResolvedValue({
      uri: 'file:///cache/pnl-daily-2026-11-28.pdf',
    });
    mockIsAvailableAsync.mockResolvedValue(true);
    mockShareAsync.mockResolvedValue(undefined);

    const result = await exportReportPdf({ type: 'daily', date: '2026-11-28' });

    expect(mockDownloadFileAsync).toHaveBeenCalledWith(
      'http://localhost:3000/api/reports/pdf?type=daily&date=2026-11-28',
      { uri: 'file:///cache/pnl-daily-2026-11-28.pdf' },
      {
        headers: { Authorization: 'Bearer jwt-report-token' },
        idempotent: true,
      }
    );
    expect(mockShareAsync).toHaveBeenCalledWith(
      'file:///cache/pnl-daily-2026-11-28.pdf',
      {
        mimeType: 'application/pdf',
        UTI: 'com.adobe.pdf',
        dialogTitle: 'Share pnl-daily-2026-11-28.pdf',
      }
    );
    expect(result).toEqual({
      filename: 'pnl-daily-2026-11-28.pdf',
      uri: 'file:///cache/pnl-daily-2026-11-28.pdf',
    });
  });

  it('throws a clear error when sharing is unavailable', async () => {
    mockDownloadFileAsync.mockResolvedValue({
      uri: 'file:///cache/pnl-monthly-2026-11.pdf',
    });
    mockIsAvailableAsync.mockResolvedValue(false);

    await expect(
      exportReportPdf({ type: 'monthly', month: '2026-11' })
    ).rejects.toThrow('Sharing is not available on this device.');
    expect(mockShareAsync).not.toHaveBeenCalled();
  });
});
