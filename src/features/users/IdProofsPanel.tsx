import { useState } from 'react';
import { CheckCircle2, FileText, IdCard, RotateCcw, XCircle } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ReasonDialog } from '@/components/shared/ReasonDialog';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/primitives';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/query-keys';
import { toastError, toastSuccess } from '@/lib/api/mutations';
import { formatDateTime } from '@/lib/format';

type IdProofStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

/** user-service UserDocumentResponse, relayed by admin-service GET /api/admin/users/{id}/documents. */
interface IdProof {
  documentType: string;
  verificationStatus: IdProofStatus;
  uploadedAt: string;
  reviewNote: string | null;
  reviewedAt: string | null;
}

const LABEL: Record<string, string> = {
  AADHAAR_FRONT: 'Aadhaar (front)',
  AADHAAR_BACK: 'Aadhaar (back)',
  PAN_CARD: 'PAN card',
  DRIVING_LICENCE: 'Driving licence',
  PASSPORT: 'Passport',
  VOTER_ID: 'Voter ID',
  COLLEGE_ID: 'College / school ID',
};

const STATUS: Record<IdProofStatus, { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  PENDING: { label: 'Pending review', tone: 'warning' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
};

const key = (userId: number) => [...qk.users.detail(userId), 'id-proofs'] as const;

/**
 * A student's ID proofs: list, view (an audited, never-cached download opened as a short-lived blob URL —
 * no public link exists), verify, reject with a reason the student sees, or reset to pending.
 */
export function IdProofsPanel({ userId }: { userId: number }) {
  const client = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: key(userId),
    queryFn: ({ signal }) => api.get<IdProof[]>(`/api/admin/users/${userId}/documents`, undefined, signal),
  });
  const review = useMutation({
    mutationFn: (v: { type: string; status: IdProofStatus; note?: string }) =>
      api.put<IdProof>(`/api/admin/users/${userId}/documents/${v.type}/review`, { status: v.status, note: v.note ?? null }),
    onSuccess: (_, v) =>
      toastSuccess(
        v.status === 'VERIFIED' ? 'ID proof verified' : v.status === 'REJECTED' ? 'ID proof rejected' : 'Moved back to pending',
        v.status === 'REJECTED' ? 'The student is notified with your reason and can upload again.' : undefined,
      ),
    onError: (e) => toastError(e, 'Could not update the ID proof'),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: key(userId) });
      void client.invalidateQueries({ queryKey: qk.audit.all });
    },
  });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  async function view(type: string) {
    setOpening(type);
    try {
      const blob = await api.blob(`/api/admin/users/${userId}/documents/${type}/file`);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toastError(e, 'Could not open the document');
    } finally {
      setOpening(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IdCard className="size-4 text-muted-foreground" /> ID proof
        </CardTitle>
        <CardDescription>Uploaded by the student in the SPACZ app. Every view is recorded in the audit log.</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : !data || data.length === 0 ? (
          <EmptyState className="py-6" icon={<FileText className="size-6" />} title="No ID proof uploaded" description="The student uploads ID proof from Profile → ID proof." />
        ) : (
          <ul className="divide-y rounded-xl border">
            {data.map((d) => {
              const busy = review.isPending && review.variables?.type === d.documentType;
              return (
                <li key={d.documentType} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <FileText className="size-4 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {LABEL[d.documentType] ?? d.documentType}
                      <Badge tone={STATUS[d.verificationStatus].tone}>{STATUS[d.verificationStatus].label}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      Uploaded {formatDateTime(d.uploadedAt)}
                      {d.reviewedAt ? ` · reviewed ${formatDateTime(d.reviewedAt)}` : ''}
                    </div>
                    {d.verificationStatus === 'REJECTED' && d.reviewNote && <div className="mt-1 text-xs text-destructive">Reason: {d.reviewNote}</div>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" loading={opening === d.documentType} onClick={() => void view(d.documentType)}>
                      View
                    </Button>
                    {d.verificationStatus !== 'VERIFIED' && (
                      <Button size="sm" variant="success" loading={busy && review.variables?.status === 'VERIFIED'} disabled={busy} onClick={() => review.mutate({ type: d.documentType, status: 'VERIFIED' })}>
                        <CheckCircle2 /> Verify
                      </Button>
                    )}
                    {d.verificationStatus !== 'REJECTED' && (
                      <Button size="sm" variant="destructive-outline" disabled={busy} onClick={() => setRejecting(d.documentType)}>
                        <XCircle /> Reject
                      </Button>
                    )}
                    {d.verificationStatus !== 'PENDING' && (
                      <Button size="sm" variant="ghost" loading={busy && review.variables?.status === 'PENDING'} disabled={busy} onClick={() => review.mutate({ type: d.documentType, status: 'PENDING' })}>
                        <RotateCcw /> Reset
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <ReasonDialog
        open={rejecting != null}
        onOpenChange={(o) => !o && setRejecting(null)}
        title={`Reject ${rejecting ? (LABEL[rejecting] ?? rejecting) : 'document'}?`}
        description="The student sees this reason in the app and can upload a new photo."
        confirmLabel="Reject"
        maxLength={300}
        pending={review.isPending}
        onConfirm={(reason) => review.mutate({ type: rejecting!, status: 'REJECTED', note: reason }, { onSuccess: () => setRejecting(null) })}
      />
    </Card>
  );
}
