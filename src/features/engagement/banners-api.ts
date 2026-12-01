import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/query-keys';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';

export type BannerAudience = 'ALL_USERS' | 'STUDY_HALLS';
export type BannerStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Banner {
  id: number;
  title: string;
  description: string | null;
  imageUrl: string;
  audience: BannerAudience;
  studyHallIds: number[];
  startAt: string;
  endAt: string;
  active: boolean;
  displayOrder: number;
  status: BannerStatus;
  rejectionReason: string | null;
  /** Set when a vendor submitted it (needs approval before it shows). */
  submittedByVendorId: number | null;
  live: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BannerInput {
  title: string;
  description: string | null;
  imageUrl: string;
  audience: BannerAudience;
  studyHallIds: number[];
  startAt: string;
  endAt: string;
  active: boolean;
  displayOrder: number;
}

const BASE = '/api/admin/banners';
export const bannerKeys = { all: ['banners'] as const, list: (status?: BannerStatus) => ['banners', 'list', status ?? 'ALL'] as const };
const invalidate = [bannerKeys.all, qk.audit.all];

export const bannersApi = {
  list: (status?: BannerStatus, signal?: AbortSignal) => api.get<Banner[]>(BASE, { status }, signal),
  create: (body: BannerInput) => api.post<Banner>(BASE, body),
  update: (id: number, body: BannerInput) => api.put<Banner>(`${BASE}/${id}`, body),
  setActive: (id: number, active: boolean) => api.patch<Banner>(`${BASE}/${id}/active`, { active }),
  approve: (id: number) => api.post<Banner>(`${BASE}/${id}/approve`),
  reject: (id: number, reason: string) => api.post<Banner>(`${BASE}/${id}/reject`, { reason }),
  reorder: (ids: number[]) => api.put<Banner[]>(`${BASE}/order`, ids),
  remove: (id: number) => api.del(`${BASE}/${id}`),
};

export function useBanners(status?: BannerStatus) {
  return useQuery({ queryKey: bannerKeys.list(status), queryFn: ({ signal }) => bannersApi.list(status, signal) });
}

export function useSaveBanner() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; body: BannerInput }) => (v.id ? bannersApi.update(v.id, v.body) : bannersApi.create(v.body)),
    onSuccess: (b, v) => toastSuccess(v.id ? `“${b.title}” updated` : `“${b.title}” created`, b.live ? 'It is showing in the student app now.' : undefined),
    onSettled: () => invalidateAll(client, invalidate),
  });
}

export function useBannerAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (v: { banner: Banner; action: 'approve' | 'reject' | 'toggle' | 'delete'; reason?: string }): Promise<unknown> => {
      const id = v.banner.id;
      switch (v.action) {
        case 'approve':
          return bannersApi.approve(id);
        case 'reject':
          return bannersApi.reject(id, v.reason ?? '');
        case 'toggle':
          return bannersApi.setActive(id, !v.banner.active);
        case 'delete':
          return bannersApi.remove(id);
      }
    },
    onSuccess: (_r, v) => {
      const t = `“${v.banner.title}”`;
      toastSuccess(
        v.action === 'approve' ? `${t} approved` : v.action === 'reject' ? `${t} rejected` : v.action === 'delete' ? `${t} deleted` : `${t} ${v.banner.active ? 'disabled' : 'enabled'}`,
      );
    },
    onError: (e, v) => toastError(e, `Could not update “${v.banner.title}”`),
    onSettled: () => invalidateAll(client, invalidate),
  });
}

export function useReorderBanners() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => bannersApi.reorder(ids),
    onError: (e) => toastError(e, 'Could not reorder banners'),
    onSettled: () => invalidateAll(client, invalidate),
  });
}
