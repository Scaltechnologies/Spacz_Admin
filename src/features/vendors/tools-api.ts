import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { toastError, toastSuccess } from '@/lib/api/mutations';
import { qk } from '@/lib/api/query-keys';

// ── Commission ─────────────────────────────────────────────────────────────────────────────────

/** `configured` null = not set at this level; `effective` is what bookings use (hall → vendor → platform default). */
export interface CommissionView {
  configured: number | null;
  effective: number;
  vendorConfigured: number | null;
  platformDefault: number;
}

export type CommissionTarget = { kind: 'vendor'; id: number } | { kind: 'hall'; id: number };

const commissionPath = (t: CommissionTarget) =>
  t.kind === 'vendor' ? `/api/admin/vendors/${t.id}/commission` : `/api/admin/studyhalls/${t.id}/commission`;
const commissionKey = (t: CommissionTarget) => ['commission', t.kind, t.id] as const;

export function useCommission(target: CommissionTarget) {
  return useQuery({ queryKey: commissionKey(target), queryFn: ({ signal }) => api.get<CommissionView>(commissionPath(target), undefined, signal) });
}

export function useSetCommission(target: CommissionTarget) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (commissionPercent: number | null) => api.put<CommissionView>(commissionPath(target), { commissionPercent }),
    onSuccess: (v) => toastSuccess('Commission saved', `Bookings now use ${v.effective}%.`),
    onError: (e) => toastError(e, 'Could not save the commission'),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['commission'] });
      void client.invalidateQueries({ queryKey: qk.audit.all });
      void client.invalidateQueries({ queryKey: ['insights'] });
    },
  });
}

// ── KYC ────────────────────────────────────────────────────────────────────────────────────────

export type KycStatus = 'PENDING' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';
export type KycDocumentType = 'PAN_CARD' | 'AADHAAR' | 'GST_CERTIFICATE' | 'BUSINESS_PROOF' | 'BANK_PROOF';

export interface KycDocument {
  id: number;
  documentType: KycDocumentType;
  documentNumber: string | null;
  contentType: string;
  sizeBytes: number;
  originalFilename: string | null;
  uploadedAt: string;
}

export interface KycView {
  vendorId: number;
  status: KycStatus;
  rejectionReason: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  documents: KycDocument[];
}

export const KYC_DOCUMENT_LABEL: Record<KycDocumentType, string> = {
  PAN_CARD: 'PAN card',
  AADHAAR: 'Aadhaar',
  GST_CERTIFICATE: 'GST certificate',
  BUSINESS_PROOF: 'Business proof',
  BANK_PROOF: 'Bank proof',
};

const kycKey = (vendorId: number) => ['kyc', vendorId] as const;

export function useKyc(vendorId: number | null | undefined) {
  return useQuery({
    queryKey: kycKey(vendorId ?? -1),
    queryFn: ({ signal }) => api.get<KycView>(`/api/admin/vendors/${vendorId}/kyc`, undefined, signal),
    enabled: !!vendorId,
  });
}

export function useReviewKyc(vendorId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { action: 'verify' } | { action: 'reject'; reason: string }) =>
      v.action === 'verify'
        ? api.post<KycView>(`/api/admin/vendors/${vendorId}/kyc/verify`)
        : api.post<KycView>(`/api/admin/vendors/${vendorId}/kyc/reject`, { reason: v.reason }),
    onSuccess: (k) => toastSuccess(k.status === 'VERIFIED' ? 'KYC verified' : 'KYC rejected'),
    onError: (e) => toastError(e, 'Could not update the KYC'),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: kycKey(vendorId) });
      void client.invalidateQueries({ queryKey: qk.audit.all });
    },
  });
}

/** Opens a KYC document in a new tab. Fetched with the admin token (documents are never public). */
export async function openKycDocument(vendorId: number, documentId: number) {
  const blob = await api.blob(`/api/admin/vendors/${vendorId}/kyc/documents/${documentId}/file`);
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
