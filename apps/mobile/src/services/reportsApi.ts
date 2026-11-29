import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  CategoryWiseReportResponse,
  DailyReportResponse,
  MonthlyReportResponse,
} from '@plywood/shared-types';
import { API_BASE_URL } from '../config/env';
import { api, ApiError, getAuthToken } from './apiClient';
import {
  buildPdfReportPath,
  getPdfFilename,
  PdfReportParams,
} from './reportsHelpers';

export function fetchDailyReport(date: string): Promise<DailyReportResponse> {
  return api.get<DailyReportResponse>(
    `/reports/daily?date=${encodeURIComponent(date)}`
  );
}

export function fetchMonthlyReport(
  month: string
): Promise<MonthlyReportResponse> {
  return api.get<MonthlyReportResponse>(
    `/reports/monthly?month=${encodeURIComponent(month)}`
  );
}

export function fetchCategoryWiseReport(
  from: string,
  to: string
): Promise<CategoryWiseReportResponse> {
  const search = new URLSearchParams({ from, to });
  return api.get<CategoryWiseReportResponse>(
    `/reports/category-wise?${search.toString()}`
  );
}

export interface ExportPdfResult {
  filename: string;
  uri?: string;
}

/**
 * Downloads the P&L PDF from the API and opens the native share sheet
 * (or triggers a browser download on web).
 */
export async function exportReportPdf(
  params: PdfReportParams
): Promise<ExportPdfResult> {
  const url = `${API_BASE_URL}${buildPdfReportPath(params)}`;
  const filename = getPdfFilename(params);
  const token = getAuthToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

  if (Platform.OS === 'web') {
    const response = await fetch(url, { headers });
    if (!response.ok) {
      throw new ApiError(
        response.status,
        `Unable to export PDF (status ${response.status}).`
      );
    }
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(blobUrl);
    return { filename };
  }

  const destination = new File(Paths.cache, filename);
  const downloaded = await File.downloadFileAsync(url, destination, {
    headers,
    idempotent: true,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(downloaded.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: `Share ${filename}`,
  });

  return { filename, uri: downloaded.uri };
}
