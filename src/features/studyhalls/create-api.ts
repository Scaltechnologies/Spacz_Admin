import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/query-keys';
import { invalidateAll, toastError } from '@/lib/api/mutations';
import type { DayOfWeek, StudyHallDetail } from '@/lib/api/types';

/**
 * Admin-side hall creation. Every call acts as the chosen vendor on the backend, so the vendor's own
 * validation, ownership and approval rules apply (the hall starts as DRAFT and still needs approval).
 */
export interface HallDetailsInput {
  name: string;
  description: string | null;
  addressLine: string;
  city: string;
  state: string;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  contactPhone: string | null;
  alternatePhone: string | null;
  contactEmail: string | null;
  pricePerDay: number;
  pricePerMonth: number | null;
  rules: string | null;
  openingTime: string;
  closingTime: string;
}

export interface Floor {
  id: number;
  floorNumber: number;
  name: string;
  description: string | null;
  displayOrder: number;
}

export interface BlockInput {
  name: string;
  floorId: number | null;
  totalRows?: number;
  totalColumns?: number;
  seatNumberPrefix?: string | null;
  dailyPrice?: number | null;
  monthlyPrice?: number | null;
  layoutTemplate?: string | null;
}

export interface DayHoursInput {
  dayOfWeek: DayOfWeek;
  openTime: string | null;
  closeTime: string | null;
  closed: boolean;
}

const base = (vendorId: number) => `/api/admin/vendors/${vendorId}/studyhalls`;

export const hallCreateApi = {
  create: (vendorId: number, body: HallDetailsInput) => api.post<StudyHallDetail>(base(vendorId), body),
  update: (vendorId: number, id: number, body: HallDetailsInput) => api.put<StudyHallDetail>(`${base(vendorId)}/${id}`, body),
  hours: (vendorId: number, id: number, days: DayHoursInput[]) => api.put<StudyHallDetail>(`${base(vendorId)}/${id}/operating-hours`, { days }),
  image: (vendorId: number, id: number, file: File, cover: boolean) => {
    const form = new FormData();
    form.append('file', file);
    return api.upload<StudyHallDetail>(`${base(vendorId)}/${id}/images?cover=${cover}`, form);
  },
  amenities: (vendorId: number, id: number, ids: number[]) => api.post<StudyHallDetail>(`${base(vendorId)}/${id}/amenities`, ids),
  programs: (vendorId: number, id: number, ids: number[]) => api.post<StudyHallDetail>(`${base(vendorId)}/${id}/programs`, ids),
  floors: (vendorId: number, id: number, signal?: AbortSignal) => api.get<Floor[]>(`${base(vendorId)}/${id}/floors`, undefined, signal),
  addFloor: (vendorId: number, id: number, body: { floorNumber: number; name: string }) => api.post<Floor>(`${base(vendorId)}/${id}/floors`, body),
  addBlock: (vendorId: number, id: number, body: BlockInput) => api.post<unknown>(`${base(vendorId)}/${id}/blocks`, body),
  submit: (vendorId: number, id: number) => api.post<StudyHallDetail>(`${base(vendorId)}/${id}/submit`),
};

export function useHallFloors(vendorId: number | null, hallId: number | null) {
  return useQuery({
    queryKey: ['halls', 'floors', vendorId, hallId],
    queryFn: ({ signal }) => hallCreateApi.floors(vendorId!, hallId!, signal),
    enabled: vendorId != null && hallId != null,
  });
}

/** Runs one step and refreshes the hall (and lists) afterwards. */
export function useHallStep<V, R = unknown>(hallId: number | null, fn: (v: V) => Promise<R>, failure: string) {
  const client = useQueryClient();
  return useMutation<R, Error, V>({
    mutationFn: fn,
    onError: (e) => toastError(e, failure),
    onSettled: () =>
      invalidateAll(client, [qk.halls.all, qk.audit.all, ['halls', 'floors'], ...(hallId != null ? [qk.halls.detail(hallId)] : [])]),
  });
}
