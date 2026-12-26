import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import { qk } from '@/lib/api/query-keys';
import type { Tone } from '@/lib/status';
import type { BookingPlan, BookingStatus, PageResponse } from '@/lib/api/types';

/** Coupons are stored, validated and counted by studyhall-service; admin-service audits every change. */
export type CouponState = 'ACTIVE' | 'SCHEDULED' | 'EXPIRED' | 'EXHAUSTED' | 'INACTIVE' | 'ARCHIVED';
export type DiscountType = 'PERCENTAGE' | 'FIXED';
export type RedemptionStatus = 'RESERVED' | 'REDEEMED' | 'RELEASED';

export const COUPON_STATES: CouponState[] = ['ACTIVE', 'SCHEDULED', 'EXPIRED', 'EXHAUSTED', 'INACTIVE', 'ARCHIVED'];

export const COUPON_STATE_META: Record<CouponState, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  SCHEDULED: { label: 'Scheduled', tone: 'info' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  EXHAUSTED: { label: 'Fully used', tone: 'orange' },
  INACTIVE: { label: 'Inactive', tone: 'warning' },
  ARCHIVED: { label: 'Archived', tone: 'neutral' },
};

export const REDEMPTION_META: Record<RedemptionStatus, { label: string; tone: Tone }> = {
  RESERVED: { label: 'Awaiting payment', tone: 'warning' },
  REDEEMED: { label: 'Redeemed', tone: 'success' },
  RELEASED: { label: 'Not used', tone: 'neutral' },
};

export interface Coupon {
  id: number;
  code: string;
  title: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minBookingAmount: number | null;
  startsAt: string;
  expiresAt: string;
  /** null = unlimited */
  totalUsageLimit: number | null;
  perUserLimit: number | null;
  /** null = daily and monthly */
  applicablePlan: BookingPlan | null;
  allHalls: boolean;
  halls: { id: number; name: string }[] | null;
  active: boolean;
  archived: boolean;
  state: CouponState;
  redeemedCount: number;
  reservedCount: number;
  uniqueUsers: number;
  /** null = unlimited */
  remainingUses: number | null;
  totalDiscount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponInput {
  code: string;
  title: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: number;
  maxDiscount: number | null;
  minBookingAmount: number | null;
  startsAt: string;
  expiresAt: string;
  totalUsageLimit: number | null;
  perUserLimit: number | null;
  applicablePlan: BookingPlan | null;
  studyHallIds: number[];
  active: boolean;
}

export interface CouponRedemption {
  id: number;
  couponId: number;
  couponCode: string;
  status: RedemptionStatus;
  bookingId: number;
  bookingReference: string;
  bookingStatus: BookingStatus | null;
  studyHallId: number;
  studyHallName: string | null;
  userId: number;
  studentName: string | null;
  studentPhone: string | null;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
  reservedAt: string;
  redeemedAt: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
}

export interface CouponListParams {
  q?: string;
  state?: CouponState;
  studyHallId?: number;
  page?: number;
  size?: number;
}

export interface RedemptionListParams {
  couponId?: number;
  userId?: number;
  status?: RedemptionStatus;
  page?: number;
  size?: number;
}

export const couponsApi = {
  list: (p: CouponListParams, signal?: AbortSignal) => api.get<PageResponse<Coupon>>('/api/admin/coupons', { ...p }, signal),
  get: (id: number, signal?: AbortSignal) => api.get<Coupon>(`/api/admin/coupons/${id}`, undefined, signal),
  redemptions: (p: RedemptionListParams, signal?: AbortSignal) =>
    api.get<PageResponse<CouponRedemption>>('/api/admin/coupons/redemptions', { ...p }, signal),
  create: (body: CouponInput) => api.post<Coupon>('/api/admin/coupons', body),
  update: (id: number, body: CouponInput) => api.put<Coupon>(`/api/admin/coupons/${id}`, body),
  setActive: (id: number, active: boolean) => api.patch<Coupon>(`/api/admin/coupons/${id}/active`, { active }),
  archive: (id: number) => api.del(`/api/admin/coupons/${id}`),
};

export const couponKeys = {
  all: ['coupons'] as const,
  list: (p: object) => ['coupons', 'list', p] as const,
  detail: (id: number) => ['coupons', 'detail', id] as const,
  redemptions: (p: object) => ['coupons', 'redemptions', p] as const,
};

export function useCoupons(p: CouponListParams) {
  return useQuery({ queryKey: couponKeys.list(p), queryFn: ({ signal }) => couponsApi.list(p, signal), placeholderData: keepPreviousData });
}

export function useCoupon(id: number | null) {
  return useQuery({ queryKey: couponKeys.detail(id ?? -1), queryFn: ({ signal }) => couponsApi.get(id!, signal), enabled: !!id });
}

export function useRedemptions(p: RedemptionListParams, enabled = true) {
  return useQuery({
    queryKey: couponKeys.redemptions(p),
    queryFn: ({ signal }) => couponsApi.redemptions(p, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

const touched = [couponKeys.all, qk.audit.all];

export function useSaveCoupon() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; body: CouponInput }) => (v.id ? couponsApi.update(v.id, v.body) : couponsApi.create(v.body)),
    onSuccess: (c, v) => toastSuccess(v.id ? `${c.code} updated` : `${c.code} created`),
    onSettled: () => invalidateAll(client, touched),
  });
}

export function useSetCouponActive() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { coupon: Coupon; active: boolean }) => couponsApi.setActive(v.coupon.id, v.active),
    onSuccess: (c) => toastSuccess(c.active ? `${c.code} activated` : `${c.code} deactivated`),
    onError: (e, v) => toastError(e, `Could not ${v.active ? 'activate' : 'deactivate'} ${v.coupon.code}`),
    onSettled: () => invalidateAll(client, touched),
  });
}

export function useArchiveCoupon() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (c: Coupon) => couponsApi.archive(c.id),
    onSuccess: (_r, c) => toastSuccess(`${c.code} archived`, 'Its redemption history is kept.'),
    onError: (e, c) => toastError(e, `Could not archive ${c.code}`),
    onSettled: () => invalidateAll(client, touched),
  });
}

/** An automatic offer, as far as combining it with coupons is concerned. */
export interface StackableOffer {
  id: number;
  title: string;
  discountType: 'PERCENTAGE' | 'FLAT';
  discountValue: number;
  maxDiscount: number | null;
  live: boolean;
  couponStackingAllowed: boolean;
}

const offerKey = ['offers', 'coupon-stacking'] as const;

export function useOffersForStacking() {
  return useQuery({ queryKey: offerKey, queryFn: ({ signal }) => api.get<PageResponse<StackableOffer>>('/api/admin/offers', { size: 100 }, signal) });
}

export function useSetOfferStacking() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ offer, allowed }: { offer: StackableOffer; allowed: boolean }) =>
      api.patch<StackableOffer>(`/api/admin/offers/${offer.id}/coupon-stacking`, { allowed }),
    onSuccess: (o) => toastSuccess(o.couponStackingAllowed ? 'Coupons can be combined with this offer' : 'Coupons can no longer be combined with this offer'),
    onError: (e) => toastError(e, 'The offer was not changed'),
    onSettled: () => invalidateAll(client, [offerKey, qk.audit.all]),
  });
}
