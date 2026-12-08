import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/query-keys';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import type { StudyHallStatus } from '@/lib/api/types';

// ---------------------------------------------------------------------------
// Space categories (studyhall-service /api/categories) — the "Explore by space" row in the student app.
// ---------------------------------------------------------------------------
export interface Category {
  id: number;
  name: string;
  description: string | null;
  iconUrl: string | null;
  displayOrder: number;
  active: boolean;
  /** Halls tagged into it (any status) */
  hallCount: number;
}

export interface CategoryInput {
  name: string;
  description: string | null;
  iconUrl: string | null;
  displayOrder: number;
  active: boolean;
}

export interface CategoryHall {
  id: number;
  name: string;
  city: string | null;
  status: StudyHallStatus;
}

const BASE = '/api/categories';
export const categoriesApi = {
  list: (signal?: AbortSignal) => api.get<Category[]>(`${BASE}/all`, undefined, signal),
  create: (body: CategoryInput) => api.post<Category>(BASE, body),
  update: (id: number, body: CategoryInput) => api.put<Category>(`${BASE}/${id}`, body),
  remove: (id: number) => api.del(`${BASE}/${id}`),
  halls: (id: number, signal?: AbortSignal) => api.get<CategoryHall[]>(`${BASE}/${id}/halls`, undefined, signal),
  setHalls: (id: number, hallIds: number[]) => api.put<CategoryHall[]>(`${BASE}/${id}/halls`, { hallIds }),
};

const invalidate = [qk.categories.all, qk.audit.all];

export function useCategories() {
  return useQuery({ queryKey: qk.categories.all, queryFn: ({ signal }) => categoriesApi.list(signal) });
}

export function useCategoryHalls(id: number | null) {
  return useQuery({
    queryKey: qk.categories.halls(id ?? 0),
    queryFn: ({ signal }) => categoriesApi.halls(id!, signal),
    enabled: id != null,
  });
}

export function useSaveCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; body: CategoryInput }) => (v.id ? categoriesApi.update(v.id, v.body) : categoriesApi.create(v.body)),
    onSuccess: (c, v) => toastSuccess(v.id ? `${c.name} updated` : `${c.name} created`),
    onSettled: () => invalidateAll(client, invalidate),
  });
}

export function useSetCategoryActive() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (c: Category) =>
      categoriesApi.update(c.id, { name: c.name, description: c.description, iconUrl: c.iconUrl, displayOrder: c.displayOrder, active: !c.active }),
    onSuccess: (c) => toastSuccess(c.active ? `${c.name} is showing in the app` : `${c.name} is hidden from the app`),
    onError: (e, c) => toastError(e, `Could not update ${c.name}`),
    onSettled: () => invalidateAll(client, invalidate),
  });
}

export function useDeleteCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (c: Category) => categoriesApi.remove(c.id),
    onSuccess: (_r, c) => toastSuccess(`${c.name} deleted`),
    onError: (e, c) => toastError(e, `Could not delete ${c.name}`),
    onSettled: () => invalidateAll(client, invalidate),
  });
}

export function useSetCategoryHalls() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { category: Category; hallIds: number[] }) => categoriesApi.setHalls(v.category.id, v.hallIds),
    onSuccess: (halls, v) => toastSuccess(`${v.category.name}: ${halls.length} ${halls.length === 1 ? 'hall' : 'halls'}`),
    onError: (e, v) => toastError(e, `Could not update the halls in ${v.category.name}`),
    onSettled: (_r, _e, v) => invalidateAll(client, [...invalidate, qk.categories.halls(v.category.id)]),
  });
}
