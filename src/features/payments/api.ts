import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import { qk } from '@/lib/api/query-keys';
import type { AuditLog, PageResponse } from '@/lib/api/types';

/**
 * Admin payment settings (admin-service; see backend docs/PAYMENTS.md):
 *  - PAYMENT_MODE: which method(s) student checkout accepts, platform-wide.
 *  - Razorpay credentials: encrypted at rest; secrets are only ever returned masked.
 *  - Pay at Hall switch per vendor.
 * studyhall-service caches mode and credentials for about 60 seconds, so changes apply within a minute.
 */

export type PaymentMode = 'ONLINE_ONLY' | 'PAY_AT_HALL_ONLY' | 'BOTH';
export type GatewayMode = 'TEST' | 'LIVE';

export interface GatewayConfig {
  id: number;
  provider: string;
  mode: GatewayMode;
  keyId: string;
  keySecretMasked: string | null;
  webhookSecretMasked: string | null;
  webhookSecretConfigured: boolean;
  active: boolean;
  updatedBy: number | null;
  updatedAt: string | null;
}

export interface GatewayConfigUpdate {
  keyId: string;
  /** Blank keeps the stored secret (required the first time). */
  keySecret?: string;
  /** Blank keeps the stored secret. */
  webhookSecret?: string;
  mode: GatewayMode;
  isActive: boolean;
}

export type PaymentStatus =
  | 'CREATED'
  | 'PENDING'
  | 'PROCESSING'
  | 'AWAITING_VENDOR_CONFIRMATION'
  | 'SUCCESS'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REFUND_PENDING'
  | 'REFUNDED';

export interface PaymentAttempt {
  attemptNumber: number;
  gatewayProvider: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  status: PaymentStatus;
  failureCode: string | null;
  failureReason: string | null;
  signatureVerified: boolean | null;
  createdAt: string;
}

export interface AdminPayment {
  paymentId: number;
  bookingId: number;
  bookingReference: string;
  userId: number;
  vendorId: number;
  paymentMethod: 'ONLINE' | 'PAY_AT_HALL';
  status: PaymentStatus;
  amount: number;
  currency: string;
  failureReason: string | null;
  expiresAt: string | null;
  gatewayRefundId: string | null;
  refundedAt: string | null;
  createdAt: string;
  updatedAt: string;
  attempts: PaymentAttempt[];
}

export interface PaymentAuditEvent {
  id: number;
  paymentId: number;
  actorType: string;
  actorId: number | null;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  metadata: string | null;
  createdAt: string;
}

export const RAZORPAY = 'razorpay';

export const paymentKeys = {
  mode: ['payments', 'mode'] as const,
  gateway: (provider: string) => ['payments', 'gateway', provider] as const,
  vendorPayAtHall: (vendorId: number) => ['payments', 'vendor-pay-at-hall', vendorId] as const,
  bookingPayments: (bookingId: number) => ['payments', 'booking', bookingId] as const,
  auditEvents: (paymentId: number) => ['payments', 'audit-events', paymentId] as const,
};

export const paymentsApi = {
  getMode: (signal?: AbortSignal) => api.get<{ paymentMode: PaymentMode }>('/api/admin/settings/payment-mode', undefined, signal),
  setMode: (paymentMode: PaymentMode) => api.patch<{ paymentMode: PaymentMode }>('/api/admin/settings/payment-mode', { paymentMode }),
  /** null when the provider has never been configured (404). */
  getGateway: async (provider: string, signal?: AbortSignal): Promise<GatewayConfig | null> => {
    try {
      return await api.get<GatewayConfig>(`/api/admin/payment-gateway/${provider}`, undefined, signal);
    } catch (e) {
      if (isApiError(e) && e.status === 404) return null;
      throw e;
    }
  },
  saveGateway: (provider: string, body: GatewayConfigUpdate) =>
    api.put<GatewayConfig>(`/api/admin/payment-gateway/${provider}`, {
      ...body,
      keySecret: body.keySecret?.trim() || null,
      webhookSecret: body.webhookSecret?.trim() || null,
    }),
  setVendorPayAtHall: (vendorId: number, enabled: boolean) =>
    api.patch<{ vendorId: number; payAtHallEnabled: boolean }>(`/api/admin/vendors/${vendorId}/pay-at-hall`, { enabled }),
  /**
   * The backend has no read endpoint for this switch (default: enabled), and only admins change it, each
   * change recorded in the audit log. So the latest VENDOR_PAY_AT_HALL_UPDATED entry is the current value.
   */
  getVendorPayAtHall: async (vendorId: number, signal?: AbortSignal) => {
    const page = await api.get<PageResponse<AuditLog>>(
      '/api/admin/audit-logs',
      { action: 'VENDOR_PAY_AT_HALL_UPDATED', entityType: 'VENDOR', entityId: vendorId, page: 0, size: 1 },
      signal,
    );
    const latest = page.content[0];
    return {
      enabled: latest ? !/^disabled/i.test(latest.description ?? '') : true,
      changedAt: latest?.timestamp ?? null,
      changedBy: latest?.actorEmail ?? null,
    };
  },
  bookingPayments: (bookingId: number, signal?: AbortSignal) =>
    api.get<AdminPayment[]>(`/api/admin/bookings/${bookingId}/payments`, undefined, signal),
  auditEvents: (paymentId: number, signal?: AbortSignal) =>
    api.get<PaymentAuditEvent[]>(`/api/admin/payments/${paymentId}/audit-events`, undefined, signal),
};

export function usePaymentMode() {
  return useQuery({ queryKey: paymentKeys.mode, queryFn: ({ signal }) => paymentsApi.getMode(signal).then((r) => r.paymentMode) });
}

export const MODE_LABEL: Record<PaymentMode, string> = {
  BOTH: 'Online and Pay at Hall',
  ONLINE_ONLY: 'Online only',
  PAY_AT_HALL_ONLY: 'Pay at Hall only',
};

export function modeFromSwitches(online: boolean, payAtHall: boolean): PaymentMode | null {
  if (online && payAtHall) return 'BOTH';
  if (online) return 'ONLINE_ONLY';
  if (payAtHall) return 'PAY_AT_HALL_ONLY';
  return null; // at least one method must stay on
}

export function useSetPaymentMode() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: paymentsApi.setMode,
    onSuccess: ({ paymentMode }) => {
      client.setQueryData(paymentKeys.mode, paymentMode);
      toastSuccess('Checkout methods updated', `${MODE_LABEL[paymentMode]}. Student apps pick this up within a minute.`);
    },
    onError: (e) => toastError(e, 'Could not change checkout methods'),
    onSettled: () => invalidateAll(client, [paymentKeys.mode, qk.audit.all]),
  });
}

export function useGatewayConfig(provider = RAZORPAY) {
  return useQuery({ queryKey: paymentKeys.gateway(provider), queryFn: ({ signal }) => paymentsApi.getGateway(provider, signal) });
}

export function useSaveGatewayConfig(provider = RAZORPAY) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: GatewayConfigUpdate & { successMessage?: string }) => paymentsApi.saveGateway(provider, v),
    onSuccess: (saved, v) => {
      client.setQueryData(paymentKeys.gateway(provider), saved);
      toastSuccess(v.successMessage ?? 'Razorpay settings saved', 'Payments use the new settings within a minute, without a restart.');
    },
    onError: (e) => toastError(e, 'Could not save Razorpay settings'),
    onSettled: () => invalidateAll(client, [paymentKeys.gateway(provider), qk.audit.all]),
  });
}

export function useVendorPayAtHall(vendorId: number) {
  return useQuery({
    queryKey: paymentKeys.vendorPayAtHall(vendorId),
    queryFn: ({ signal }) => paymentsApi.getVendorPayAtHall(vendorId, signal),
  });
}

export function useSetVendorPayAtHall(vendorId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => paymentsApi.setVendorPayAtHall(vendorId, enabled),
    onSuccess: (r) => {
      client.setQueryData(paymentKeys.vendorPayAtHall(vendorId), { enabled: r.payAtHallEnabled, changedAt: new Date().toISOString(), changedBy: null });
      toastSuccess(r.payAtHallEnabled ? 'Pay at Hall enabled' : 'Pay at Hall disabled', 'Applies to all of this vendor’s study halls.');
    },
    onError: (e) => toastError(e, 'Could not change Pay at Hall'),
    onSettled: () => invalidateAll(client, [paymentKeys.vendorPayAtHall(vendorId), qk.audit.all]),
  });
}

export function useBookingPayments(bookingId: number | null) {
  return useQuery({
    queryKey: paymentKeys.bookingPayments(bookingId ?? -1),
    queryFn: ({ signal }) => paymentsApi.bookingPayments(bookingId!, signal),
    enabled: bookingId !== null,
  });
}

export function usePaymentAuditEvents(paymentId: number | null) {
  return useQuery({
    queryKey: paymentKeys.auditEvents(paymentId ?? -1),
    queryFn: ({ signal }) => paymentsApi.auditEvents(paymentId!, signal),
    enabled: paymentId !== null,
  });
}

/** Razorpay key ids start with rzp_test_ or rzp_live_; a mismatch with the mode is almost always a mistake. */
export function keyIdMismatch(keyId: string, mode: GatewayMode): string | null {
  const k = keyId.trim();
  if (!k) return null;
  if (mode === 'LIVE' && k.startsWith('rzp_test_')) return 'This is a TEST key id, but the mode is LIVE.';
  if (mode === 'TEST' && k.startsWith('rzp_live_')) return 'This is a LIVE key id, but the mode is TEST.';
  if (!k.startsWith('rzp_')) return 'Razorpay key ids usually start with rzp_test_ or rzp_live_.';
  return null;
}
