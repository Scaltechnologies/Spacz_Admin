import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { paymentKeys, type PaymentStatus } from '@/features/payments/api';
import { api } from '@/lib/api/client';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import { qk } from '@/lib/api/query-keys';
import type { Tone } from '@/lib/status';
import type { BookingStatus, PageResponse } from '@/lib/api/types';

/**
 * Refunds are decided here and carried out by studyhall-service: approving queues a refund, and only
 * Razorpay's own confirmation makes it SUCCESSFUL.
 */
export type RefundStatus = 'REQUESTED' | 'PENDING' | 'PROCESSING' | 'SUCCESSFUL' | 'FAILED' | 'REJECTED';
export type RefundSource = 'USER_REQUEST' | 'ADMIN' | 'SYSTEM';

export const REFUND_STATUSES: RefundStatus[] = ['REQUESTED', 'PENDING', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'REJECTED'];

export const REFUND_META: Record<RefundStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: 'Requested', tone: 'warning' },
  PENDING: { label: 'Pending', tone: 'info' },
  PROCESSING: { label: 'Processing', tone: 'primary' },
  SUCCESSFUL: { label: 'Successful', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  REJECTED: { label: 'Rejected', tone: 'neutral' },
};

export const SOURCE_LABEL: Record<RefundSource, string> = {
  USER_REQUEST: 'Asked by the student',
  ADMIN: 'Started by an admin',
  SYSTEM: 'Automatic: paid, but no booking',
};

export interface Refund {
  id: number;
  refundReference: string;
  status: RefundStatus;
  source: RefundSource;
  bookingId: number;
  bookingReference: string;
  bookingStatus: BookingStatus | null;
  studyHallId: number;
  studyHallName: string | null;
  seatNumber: string | null;
  startDate: string | null;
  endDate: string | null;
  bookingTotal: number | null;
  discountAmount: number | null;
  couponCode: string | null;
  couponDiscount: number | null;
  bookedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  userId: number;
  studentName: string | null;
  studentPhone: string | null;
  studentEmail: string | null;
  vendorId: number;
  vendorName: string | null;
  paymentId: number;
  paymentStatus: PaymentStatus | null;
  paymentMethod: 'ONLINE' | 'PAY_AT_HALL' | null;
  gatewayPaymentId: string | null;
  gatewayRefundId: string | null;
  paidAmount: number;
  /** The most that can be returned. */
  maxAmount: number;
  /** null until an admin decided it. */
  amount: number | null;
  currency: string;
  reason: string | null;
  adminNote: string | null;
  rejectionReason: string | null;
  failureReason: string | null;
  attemptCount: number;
  requestedAt: string;
  completedAt: string | null;
  /** false while the server does not send refunds to Razorpay; approved refunds then wait. */
  gatewayEnabled: boolean;
  history?: { fromStatus: RefundStatus | null; toStatus: RefundStatus; actorType: string; actorId: number | null; note: string | null; at: string }[] | null;
}

export interface RefundSummary {
  byStatus: Record<RefundStatus, { count: number; amount: number }>;
  gatewayEnabled: boolean;
}

export interface RefundEligibility {
  bookingId: number;
  eligible: boolean;
  code: string | null;
  message: string | null;
  maxAmount: number | null;
  refund: { id: number; refundReference: string; status: RefundStatus } | null;
  /** Eligible only as an exception to the refund rules; `message` says which one it misses. */
  outsideRules?: boolean;
}

/** Until when students may cancel, and which cancelled bookings they may ask a refund for. Never an amount. */
export interface RefundPolicy {
  studentCancellationEnabled: boolean;
  cancelMinNoticeHours: number;
  refundRequestsEnabled: boolean;
  refundMinNoticeHours: number;
  /** null = no limit */
  refundRequestWindowDays: number | null;
}

export interface RefundListParams {
  q?: string;
  status?: RefundStatus;
  source?: RefundSource;
  userId?: number;
  bookingId?: number;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}

export const refundsApi = {
  list: (p: RefundListParams, signal?: AbortSignal) => api.get<PageResponse<Refund>>('/api/admin/refunds', { ...p }, signal),
  summary: (signal?: AbortSignal) => api.get<RefundSummary>('/api/admin/refunds/summary', undefined, signal),
  get: (id: number, signal?: AbortSignal) => api.get<Refund>(`/api/admin/refunds/${id}`, undefined, signal),
  eligibility: (bookingId: number, signal?: AbortSignal) => api.get<RefundEligibility>('/api/admin/refunds/eligibility', { bookingId }, signal),
  approve: (id: number, amount: number, note: string | null) => api.post<Refund>(`/api/admin/refunds/${id}/approve`, { amount, note }),
  reject: (id: number, reason: string) => api.post<Refund>(`/api/admin/refunds/${id}/reject`, { reason }),
  retry: (id: number) => api.post<Refund>(`/api/admin/refunds/${id}/retry`),
  initiate: (bookingId: number, amount: number, reason: string, outsideRules: boolean) =>
    api.post<Refund>('/api/admin/refunds', { bookingId, amount, reason, outsideRules }),
  policy: (signal?: AbortSignal) => api.get<RefundPolicy & { effectiveFrom: string; changedBy: number | null }>('/api/admin/refunds/policy', undefined, signal),
  savePolicy: (p: RefundPolicy) => api.put<RefundPolicy>('/api/admin/refunds/policy', p),
};

export const refundKeys = {
  all: ['refunds'] as const,
  list: (p: object) => ['refunds', 'list', p] as const,
  summary: ['refunds', 'summary'] as const,
  policy: ['refunds', 'policy'] as const,
  detail: (id: number) => ['refunds', 'detail', id] as const,
  eligibility: (bookingId: number) => ['refunds', 'eligibility', bookingId] as const,
};

export function useRefunds(p: RefundListParams) {
  return useQuery({ queryKey: refundKeys.list(p), queryFn: ({ signal }) => refundsApi.list(p, signal), placeholderData: keepPreviousData });
}

export function useRefundSummary() {
  return useQuery({ queryKey: refundKeys.summary, queryFn: ({ signal }) => refundsApi.summary(signal) });
}

const moving = (s: RefundStatus | undefined) => s === 'PENDING' || s === 'PROCESSING';

/** Follows a refund that is on its way: Razorpay's answer arrives by webhook. */
export function useRefund(id: number | null) {
  return useQuery({
    queryKey: refundKeys.detail(id ?? -1),
    queryFn: ({ signal }) => refundsApi.get(id!, signal),
    enabled: !!id,
    refetchInterval: (q) => (moving(q.state.data?.status) && q.state.data?.gatewayEnabled ? 15_000 : false),
  });
}

export function useRefundEligibility(bookingId: number, enabled: boolean) {
  return useQuery({ queryKey: refundKeys.eligibility(bookingId), queryFn: ({ signal }) => refundsApi.eligibility(bookingId, signal), enabled });
}

export function useRefundPolicy() {
  return useQuery({ queryKey: refundKeys.policy, queryFn: ({ signal }) => refundsApi.policy(signal) });
}

export function useSaveRefundPolicy() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: refundsApi.savePolicy,
    onSuccess: () => toastSuccess('Refund rules saved', 'They apply to bookings cancelled from now on.'),
    onError: (e) => toastError(e, 'The rules were not changed'),
    onSettled: () => invalidateAll(client, [refundKeys.all, qk.audit.all]),
  });
}

export type RefundDecision =
  | { kind: 'approve'; id: number; amount: number; note: string | null }
  | { kind: 'reject'; id: number; reason: string }
  | { kind: 'retry'; id: number }
  | { kind: 'initiate'; bookingId: number; amount: number; reason: string; outsideRules: boolean };

const DONE = { approve: 'Refund approved', reject: 'Refund rejected', retry: 'Refund will be tried again', initiate: 'Refund started' } as const;

export function useDecideRefund() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (d: RefundDecision) => {
      switch (d.kind) {
        case 'approve':
          return refundsApi.approve(d.id, d.amount, d.note);
        case 'reject':
          return refundsApi.reject(d.id, d.reason);
        case 'retry':
          return refundsApi.retry(d.id);
        case 'initiate':
          return refundsApi.initiate(d.bookingId, d.amount, d.reason, d.outsideRules);
      }
    },
    onSuccess: (r, d) =>
      toastSuccess(DONE[d.kind], d.kind !== 'reject' && !r.gatewayEnabled ? 'It waits until refunds are switched on for the server.' : undefined),
    onError: (e) => toastError(e, 'The refund was not changed'),
    onSettled: (_r, _e, d) =>
      invalidateAll(client, [refundKeys.all, qk.bookings.all, qk.audit.all, ...(d.kind === 'initiate' ? [paymentKeys.bookingPayments(d.bookingId)] : [])]),
  });
}
