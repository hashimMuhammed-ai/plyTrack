import {
  Category,
  ConfirmEntryRequest,
  DailyReportResponse,
  ParsedEntry,
  Transaction,
} from '@plywood/shared-types';
import { api } from './apiClient';

export interface PaginatedTransactions {
  data: Transaction[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns today's YYYY-MM-DD date string in Asia/Kolkata (UTC+5:30).
 */
export function getTodayISTDate(now: Date = new Date()): string {
  const istTime = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istTime.getUTCFullYear();
  const month = String(istTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istTime.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseEntry(text: string): Promise<ParsedEntry> {
  return api.post<ParsedEntry>('/entries/parse', { text: text.trim() });
}

export function confirmEntry(payload: ConfirmEntryRequest): Promise<Transaction> {
  return api.post<Transaction>('/entries/confirm', payload);
}

export function fetchCategories(): Promise<Category[]> {
  return api.get<Category[]>('/categories');
}

export function fetchDailyReport(date: string): Promise<DailyReportResponse> {
  return api.get<DailyReportResponse>(
    `/reports/daily?date=${encodeURIComponent(date)}`
  );
}

export function fetchRecentTransactions(limit = 10): Promise<PaginatedTransactions> {
  return api.get<PaginatedTransactions>(`/transactions?limit=${limit}&page=1`);
}
