import {
  CustomerLedgerResponse,
  CustomerWithBalance,
  SupplierLedgerResponse,
  SupplierWithBalance,
} from '@plywood/shared-types';
import { api } from './apiClient';

export interface PartyPayload {
  name: string;
  phone?: string | null;
}

export function fetchCustomersList(q?: string): Promise<CustomerWithBalance[]> {
  const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  return api.get<CustomerWithBalance[]>(`/customers${qs}`);
}

export function fetchCustomerLedger(id: string): Promise<CustomerLedgerResponse> {
  return api.get<CustomerLedgerResponse>(
    `/customers/${encodeURIComponent(id)}`
  );
}

export function createCustomer(
  payload: PartyPayload
): Promise<CustomerWithBalance> {
  return api.post<CustomerWithBalance>('/customers', payload);
}

export function updateCustomer(
  id: string,
  payload: Partial<PartyPayload>
): Promise<CustomerWithBalance> {
  return api.patch<CustomerWithBalance>(
    `/customers/${encodeURIComponent(id)}`,
    payload
  );
}

export function fetchSuppliersList(q?: string): Promise<SupplierWithBalance[]> {
  const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  return api.get<SupplierWithBalance[]>(`/suppliers${qs}`);
}

export function fetchSupplierLedger(id: string): Promise<SupplierLedgerResponse> {
  return api.get<SupplierLedgerResponse>(
    `/suppliers/${encodeURIComponent(id)}`
  );
}

export function createSupplier(
  payload: PartyPayload
): Promise<SupplierWithBalance> {
  return api.post<SupplierWithBalance>('/suppliers', payload);
}

export function updateSupplier(
  id: string,
  payload: Partial<PartyPayload>
): Promise<SupplierWithBalance> {
  return api.patch<SupplierWithBalance>(
    `/suppliers/${encodeURIComponent(id)}`,
    payload
  );
}
