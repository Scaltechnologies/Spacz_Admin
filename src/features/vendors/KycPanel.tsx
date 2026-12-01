import { useState } from 'react';
import { CheckCircle2, FileText, ShieldCheck, XCircle } from 'lucide-react';
import { ReasonDialog } from '@/components/shared/ReasonDialog';
import { Callout, EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/primitives';
import { toastError } from '@/lib/api/mutations';
import { formatDateTime } from '@/lib/format';
import { KYC_DOCUMENT_LABEL, openKycDocument, useKyc, useReviewKyc, type KycStatus } from './tools-api';

const STATUS: Record<KycStatus, { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }> = {
  PENDING: { label: 'Pending', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'warning' },
  VERIFIED: { label: 'Verified', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
};

/** A vendor's KYC: real status and documents from the backend, with verify / reject (with reason). */
export function KycPanel({ vendorId, compact }: { vendorId: number; compact?: boolean }) {
  const { data, isLoading, error, refetch } = useKyc(vendorId);
  const review = useReviewKyc(vendorId);
  const [rejecting, setRejecting] = useState(false);
  const [opening, setOpening] = useState<number | null>(null);

  async function view(documentId: number) {
    setOpening(documentId);
    try {
      await openKycDocument(vendorId, documentId);
    } catch (e) {
      toastError(e, 'Could not open the document');
    } finally {
      setOpening(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-muted-foreground" /> KYC
          </CardTitle>
          <CardDescription>Identity and business documents submitted by the vendor.</CardDescription>
        </div>
        {data && <Badge tone={STATUS[data.status].tone}>{STATUS[data.status].label}</Badge>}
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : (
          <>
            {data!.status === 'REJECTED' && data!.rejectionReason && (
              <Callout tone="danger" title="Rejected">
                {data!.rejectionReason}
              </Callout>
            )}
            <div className="text-xs text-muted-foreground">
              {data!.submittedAt ? `Submitted ${formatDateTime(data!.submittedAt)}` : 'Not submitted yet'}
              {data!.reviewedAt ? ` · reviewed ${formatDateTime(data!.reviewedAt)}` : ''}
            </div>
            {data!.documents.length === 0 ? (
              <EmptyState className="py-6" icon={<FileText className="size-6" />} title="No documents uploaded" description="The vendor uploads KYC documents in the Partner app." />
            ) : (
              <ul className="divide-y rounded-xl border">
                {data!.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                    <FileText className="size-4 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{KYC_DOCUMENT_LABEL[d.documentType] ?? d.documentType}</div>
                      <div className="text-xs text-muted-foreground">
                        {[d.documentNumber, d.contentType === 'application/pdf' ? 'PDF' : 'Image', `${Math.max(1, Math.round(d.sizeBytes / 1024))} KB`, `uploaded ${formatDateTime(d.uploadedAt)}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <Button size="sm" variant="outline" loading={opening === d.id} onClick={() => void view(d.id)}>
                      View
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {!compact && (data!.status === 'SUBMITTED' || data!.status === 'VERIFIED') && (
              <div className="flex flex-wrap gap-2">
                {data!.status === 'SUBMITTED' && (
                  <Button size="sm" variant="success" loading={review.isPending && review.variables?.action === 'verify'} onClick={() => review.mutate({ action: 'verify' })}>
                    <CheckCircle2 /> Verify KYC
                  </Button>
                )}
                <Button size="sm" variant="destructive-outline" onClick={() => setRejecting(true)}>
                  <XCircle /> Reject
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
      <ReasonDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title="Reject KYC?"
        description="The vendor sees this reason in the Partner app and can upload new documents."
        confirmLabel="Reject KYC"
        pending={review.isPending}
        onConfirm={(reason) => review.mutate({ action: 'reject', reason }, { onSuccess: () => setRejecting(false) })}
      />
    </Card>
  );
}
