import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/query-keys';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import { isStaleStateError } from '@/lib/api/errors';
import type { AdminWithdrawal, PageResponse, WalletEntry, WalletEntryType, WalletSummary, WithdrawalStatus } from '@/lib/api/types';

export interface WithdrawalListParams {
  status?: WithdrawalStatus;
  vendorId?: number;
  page?: number;
  size?: number;
  sort?: string;
}

export const WITHDRAWAL_SORTABLE = ['requestedAt', 'amount'];

export type WithdrawalAction =
  | { kind: 'processing'; note?: string }
  | { kind: 'paid'; payoutReference: string; note?: string }
  | { kind: 'reject'; reason: string };

export const withdrawalsApi = {
  list: (p: WithdrawalListParams, signal?: AbortSignal) => api.get<PageResponse<AdminWithdrawal>>('/api/admin/withdrawals', { ...p }, signal),
  get: (id: number, signal?: AbortSignal) => api.get<AdminWithdrawal>(`/api/admin/withdrawals/${id}`, undefined, signal),
  act: (id: number, a: WithdrawalAction) => {
    if (a.kind === 'processing') return api.post<AdminWithdrawal>(`/api/admin/withdrawals/${id}/processing`, { note: a.note || null });
    if (a.kind === 'paid') return api.post<AdminWithdrawal>(`/api/admin/withdrawals/${id}/paid`, { payoutReference: a.payoutReference, note: a.note || null });
    return api.post<AdminWithdrawal>(`/api/admin/withdrawals/${id}/reject`, { reason: a.reason });
  },
  wallet: (vendorId: number, signal?: AbortSignal) => api.get<WalletSummary>(`/api/admin/vendors/${vendorId}/wallet`, undefined, signal),
  walletEntries: (vendorId: number, p: { type?: WalletEntryType; page?: number; size?: number }, signal?: AbortSignal) =>
    api.get<PageResponse<WalletEntry>>(`/api/admin/vendors/${vendorId}/wallet/entries`, { ...p }, signal),
};

export function useWithdrawals(p: WithdrawalListParams) {
  return useQuery({ queryKey: qk.withdrawals.list(p), queryFn: ({ signal }) => withdrawalsApi.list(p, signal), placeholderData: keepPreviousData });
}

export function useWithdrawal(id: number | null, initial?: AdminWithdrawal) {
  return useQuery({
    queryKey: qk.withdrawals.detail(id ?? -1),
    queryFn: ({ signal }) => withdrawalsApi.get(id!, signal),
    enabled: !!id,
    initialData: initial,
  });
}

const DONE: Record<WithdrawalAction['kind'], string> = { processing: 'marked as processing', paid: 'marked as paid', reject: 'rejected' };

export function useWithdrawalAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: number; action: WithdrawalAction }) => withdrawalsApi.act(v.id, v.action),
    onSuccess: (w, v) => {
      client.setQueryData(qk.withdrawals.detail(w.id), w);
      toastSuccess(
        `${w.reference} ${DONE[v.action.kind]}`,
        v.action.kind === 'reject' ? 'The amount went back to the partner’s wallet.' : v.action.kind === 'paid' ? `Payout reference ${w.payoutReference}.` : 'The partner can no longer cancel it.',
      );
    },
    onError: (e, v) => {
      toastError(e, `Could not update the withdrawal`);
      if (isStaleStateError(e)) void client.invalidateQueries({ queryKey: qk.withdrawals.detail(v.id) });
    },
    onSettled: (w) => invalidateAll(client, [qk.withdrawals.all, qk.audit.all, ...(w ? [qk.wallet.summary(w.vendorId)] : [])]),
  });
}

export function useVendorWallet(vendorId: number | null | undefined) {
  return useQuery({ queryKey: qk.wallet.summary(vendorId ?? -1), queryFn: ({ signal }) => withdrawalsApi.wallet(vendorId!, signal), enabled: !!vendorId });
}

export function useVendorWalletEntries(vendorId: number | null | undefined, p: { type?: WalletEntryType; page?: number; size?: number }) {
  return useQuery({
    queryKey: qk.wallet.entries(vendorId ?? -1, p),
    queryFn: ({ signal }) => withdrawalsApi.walletEntries(vendorId!, p, signal),
    enabled: !!vendorId,
    placeholderData: keepPreviousData,
  });
}
