import { Category } from '@plywood/shared-types';
import { api } from './apiClient';

export interface UpdateCategoryPayload {
  name?: string;
  isActive?: boolean;
}

export function fetchCategoriesList(
  includeInactive = true
): Promise<Category[]> {
  const qs = includeInactive ? '?includeInactive=true' : '';
  return api.get<Category[]>(`/categories${qs}`);
}

export function createCategory(name: string): Promise<Category> {
  return api.post<Category>('/categories', { name: name.trim() });
}

export function updateCategory(
  id: string,
  payload: UpdateCategoryPayload
): Promise<Category> {
  return api.patch<Category>(
    `/categories/${encodeURIComponent(id)}`,
    payload
  );
}
