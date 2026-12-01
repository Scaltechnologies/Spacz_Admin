import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { qk } from '@/lib/api/query-keys';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import type {
  AdminPayment,
  AdminVendorDetail,
  Booking,
  BookingHistory,
  GatewayConfig,
  GatewayConfigInput,
  PageResponse,
  PaymentAuditEvent,
  PaymentMethod,
  PaymentMode,
  Transaction,
  TransactionStatus,
  TransactionSummary,
  TransactionType,
} from '@/lib/api/types';

// ---------------------------------------------------------------------------
// Ledger: GET /api/admin/transactions (+ /summary)
// ---------------------------------------------------------------------------
export interface TransactionFilters {
  userId?: number;
  vendorId?: number;
  studyHallId?: number;
  bookingId?: number;
  type?: TransactionType;
  status?: TransactionStatus;
  paymentMethod?: PaymentMethod;
  /** yyyy-MM-dd, inclusive, business time zone, applied to occurredAt. */
  from?: string;
  to?: string;
}
export interface TransactionListParams extends TransactionFilters {
  page?: number;
  size?: number;
  sort?: string;
}

/** AdminPaymentController: sort occurredAt | amount | completedAt. */
export const TRANSACTION_SORTABLE = ['occurredAt', 'amount', 'completedAt'];

export const transactionsApi = {
  list: (p: TransactionListParams, signal?: AbortSignal) =>
    api.get<PageResponse<Transaction>>('/api/admin/transactions', { ...p }, signal),
  /** The summary ignores bookingId/type/status (backend contract). */
  summary: (p: TransactionFilters, signal?: AbortSignal) =>
    api.get<TransactionSummary>(
      '/api/admin/transactions/summary',
      { userId: p.userId, vendorId: p.vendorId, studyHallId: p.studyHallId, paymentMethod: p.paymentMethod, from: p.from, to: p.to },
      signal,
    ),
  paymentAudit: (paymentId: number, signal?: AbortSignal) =>
    api.get<PaymentAuditEvent[]>(`/api/admin/payments/${paymentId}/audit-events`, undefined, signal),
};

export function useTransactions(p: TransactionListParams, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: qk.transactions.list(p),
    queryFn: ({ signal }) => transactionsApi.list(p, signal),
    placeholderData: keepPreviousData,
    enabled: opts?.enabled ?? true,
  });
}

export function useTransactionSummary(p: TransactionFilters, opts?: { enabled?: boolean }) {
  const key = { userId: p.userId, vendorId: p.vendorId, studyHallId: p.studyHallId, paymentMethod: p.paymentMethod, from: p.from, to: p.to };
  return useQuery({
    queryKey: qk.transactions.summary(key),
    queryFn: ({ signal }) => transactionsApi.summary(key, signal),
    placeholderData: keepPreviousData,
    enabled: opts?.enabled ?? true,
  });
}

export function usePaymentAudit(paymentId: number | null | undefined) {
  return useQuery({
    queryKey: qk.transactions.paymentAudit(paymentId ?? -1),
    queryFn: ({ signal }) => transactionsApi.paymentAudit(paymentId!, signal),
    enabled: !!paymentId,
  });
}

/**
 * Every ledger row matching the filters, fetched page by page (for reports).
 * Stops at `maxRows` so a huge range cannot freeze the browser; `truncated` says so.
 */
export async function fetchAllTransactions(filters: TransactionFilters, maxRows = 10_000) {
  const size = 200;
  const rows: Transaction[] = [];
  let page = 0;
  let total = 0;
  for (;;) {
    const res = await transactionsApi.list({ ...filters, page, size, sort: 'occurredAt,asc' });
    total = res.totalElements;
    rows.push(...res.content);
    if (res.last || res.content.length === 0 || rows.length >= maxRows) break;
    page += 1;
  }
  return { rows: rows.slice(0, maxRows), total, truncated: total > maxRows };
}

// ---------------------------------------------------------------------------
// One booking's money: payments (with attempts) and full history
// ---------------------------------------------------------------------------
export const bookingMoneyApi = {
  payments: (bookingId: number, signal?: AbortSignal) => api.get<AdminPayment[]>(`/api/admin/bookings/${bookingId}/payments`, undefined, signal),
  history: (bookingId: number, signal?: AbortSignal) => api.get<BookingHistory>(`/api/admin/bookings/${bookingId}/history`, undefined, signal),
  /** ADMIN manual override (no in-app payment). The optional reason is stored in the booking history. */
  confirm: (bookingId: number, reason?: string) => api.post<Booking>(`/api/bookings/${bookingId}/confirm`, reason ? { reason } : {}),
};

export function useBookingPayments(bookingId: number | null) {
  return useQuery({
    queryKey: qk.bookingMoney.payments(bookingId ?? -1),
    queryFn: ({ signal }) => bookingMoneyApi.payments(bookingId!, signal),
    enabled: !!bookingId,
    refetchInterval: 6000, // the open booking's payments update with the Bookings list
  });
}

export function useBookingHistory(bookingId: number | null) {
  return useQuery({
    queryKey: qk.bookingMoney.history(bookingId ?? -1),
    queryFn: ({ signal }) => bookingMoneyApi.history(bookingId!, signal),
    enabled: !!bookingId,
    refetchInterval: 6000, // the open booking's payments update with the Bookings list
  });
}

export function useConfirmBooking() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { bookingId: number; reason?: string }) => bookingMoneyApi.confirm(v.bookingId, v.reason),
    onSuccess: (b) => {
      client.setQueryData(qk.bookings.detail(b.id), b);
      toastSuccess(`Booking ${b.bookingReference} confirmed`, 'Recorded in the booking history as a manual admin confirmation.');
    },
    onError: (e) => toastError(e, 'Could not confirm the booking'),
    onSettled: () => invalidateAll(client, [qk.bookings.all, qk.dashboard, qk.transactions.all]),
  });
}

// ---------------------------------------------------------------------------
// Payment settings: platform payment mode, Razorpay credentials, Pay at Hall per vendor
// ---------------------------------------------------------------------------
export const paymentSettingsApi = {
  getMode: (signal?: AbortSignal) => api.get<{ paymentMode: PaymentMode }>('/api/admin/settings/payment-mode', undefined, signal),
  setMode: (paymentMode: PaymentMode) => api.patch<{ paymentMode: PaymentMode }>('/api/admin/settings/payment-mode', { paymentMode }),
  /** null when the provider was never configured (404). */
  getGateway: async (provider: string, signal?: AbortSignal) => {
    try {
      return await api.get<GatewayConfig>(`/api/admin/payment-gateway/${provider}`, undefined, signal);
    } catch (e) {
      if (isApiError(e) && e.status === 404) return null;
      throw e;
    }
  },
  saveGateway: (provider: string, body: GatewayConfigInput) => api.put<GatewayConfig>(`/api/admin/payment-gateway/${provider}`, body),
  setPayAtHall: (vendorId: number, enabled: boolean) => api.patch<unknown>(`/api/admin/vendors/${vendorId}/pay-at-hall`, { enabled }),
};

export function usePaymentMode() {
  return useQuery({ queryKey: qk.settings.paymentMode, queryFn: ({ signal }) => paymentSettingsApi.getMode(signal) });
}

export function useSetPaymentMode() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (mode: PaymentMode) => paymentSettingsApi.setMode(mode),
    onSuccess: (r) => {
      client.setQueryData(qk.settings.paymentMode, r);
      toastSuccess('Payment mode saved', 'Checkout picks up the change within about a minute.');
    },
    onError: (e) => toastError(e, 'Could not change the payment mode'),
    onSettled: () => invalidateAll(client, [qk.settings.paymentMode, qk.audit.all]),
  });
}

export function useGatewayConfig(provider = 'razorpay') {
  return useQuery({ queryKey: qk.settings.gateway(provider), queryFn: ({ signal }) => paymentSettingsApi.getGateway(provider, signal) });
}

export function useSaveGatewayConfig(provider = 'razorpay') {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: GatewayConfigInput) => paymentSettingsApi.saveGateway(provider, body),
    onSuccess: (r) => {
      client.setQueryData(qk.settings.gateway(provider), r);
      toastSuccess('Razorpay settings saved', 'New credentials take effect within 60 seconds, without a restart.');
    },
    onSettled: () => invalidateAll(client, [qk.settings.gateway(provider), qk.audit.all]),
  });
}

export function useSetPayAtHall() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { vendorId: number; enabled: boolean; label?: string }) => paymentSettingsApi.setPayAtHall(v.vendorId, v.enabled),
    onSuccess: (_r, v) => {
      client.setQueryData<AdminVendorDetail>(qk.vendors.detail(v.vendorId), (old) =>
        old ? { ...old, vendor: { ...old.vendor, profile: { ...old.vendor.profile, payAtHallEnabled: v.enabled } } } : old,
      );
      toastSuccess(`Pay at Hall ${v.enabled ? 'enabled' : 'disabled'}`, v.label ? `For ${v.label}'s study halls.` : undefined);
    },
    onError: (e, v) => toastError(e, `Could not ${v.enabled ? 'enable' : 'disable'} Pay at Hall`),
    onSettled: (_r, _e, v) => invalidateAll(client, [qk.vendors.detail(v.vendorId), qk.audit.all]),
  });
}
