import {
  CustomerWithBalance,
  SupplierWithBalance,
  Transaction,
  TransactionType,
} from '@plywood/shared-types';
import { api } from './apiClient';
import { PaginatedTransactions } from './entriesApi';

export interface ListTransactionsParams {
  type?: TransactionType;
  categoryId?: string;
  customerId?: string;
  supplierId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface UpdateTransactionPayload {
  type?: TransactionType;
  date?: string;
  amount?: number;
  amountPaid?: number;
  categoryId?: string | null;
  customerId?: string | null;
  supplierId?: string | null;
  itemName?: string | null;
  quantity?: number | null;
  unit?: string | null;
  notes?: string | null;
}

export function buildTransactionsQuery(params: ListTransactionsParams): string {
  const searchParams = new URLSearchParams();
  if (params.type) searchParams.set('type', params.type);
  if (params.categoryId) searchParams.set('categoryId', params.categoryId);
  if (params.customerId) searchParams.set('customerId', params.customerId);
  if (params.supplierId) searchParams.set('supplierId', params.supplierId);
  if (params.from) searchParams.set('from', params.from);
  if (params.to) searchParams.set('to', params.to);
  searchParams.set('page', String(params.page ?? 1));
  searchParams.set('limit', String(params.limit ?? 20));
  return searchParams.toString();
}

export function fetchTransactions(
  params: ListTransactionsParams = {}
): Promise<PaginatedTransactions> {
  const qs = buildTransactionsQuery(params);
  return api.get<PaginatedTransactions>(`/transactions?${qs}`);
}

export function fetchTransaction(id: string): Promise<Transaction> {
  return api.get<Transaction>(`/transactions/${encodeURIComponent(id)}`);
}

export function updateTransaction(
  id: string,
  payload: UpdateTransactionPayload
): Promise<Transaction> {
  return api.patch<Transaction>(
    `/transactions/${encodeURIComponent(id)}`,
    payload
  );
}

export function deleteTransaction(id: string): Promise<Transaction> {
  return api.delete<Transaction>(`/transactions/${encodeURIComponent(id)}`);
}

export function fetchCustomers(): Promise<CustomerWithBalance[]> {
  return api.get<CustomerWithBalance[]>('/customers');
}

export function fetchSuppliers(): Promise<SupplierWithBalance[]> {
  return api.get<SupplierWithBalance[]>('/suppliers');
}
