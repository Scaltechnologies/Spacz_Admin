import { useState } from 'react';
import { Link } from 'react-router';
import { Check, CircleAlert, CircleDot, RotateCcw, X } from 'lucide-react';
import { REFUND_META, SOURCE_LABEL, useDecideRefund, useRefund, type Refund, type RefundStatus } from './api';
import { RefundActionDialog, type RefundAction } from './RefundDialogs';
import { PaymentStatusBadge } from '@/features/payments/BookingPaymentsSection';
import { CopyButton } from '@/components/shared/CopyButton';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { InfoGrid, SectionTitle, Timeline } from '@/components/shared/layout-bits';
import { Callout, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { formatDate, formatDateTime, formatMoney, formatPhone, humanize } from '@/lib/format';

export function RefundStatusBadge({ status }: { status: RefundStatus }) {
  const m = REFUND_META[status] ?? { label: humanize(status), tone: 'neutral' as const };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

const STEP_TONE = { REQUESTED: 'warning', PENDING: 'info', PROCESSING: 'primary', SUCCESSFUL: 'success', FAILED: 'danger', REJECTED: 'neutral' } as const;

function Details({ r }: { r: Refund }) {
  const [action, setAction] = useState<RefundAction | null>(null);
  const [retrying, setRetrying] = useState(false);
  const decide = useDecideRefund();
  const discount = Number(r.discountAmount ?? 0);
  return (
    <>
      <div className="rounded-2xl border bg-gradient-to-br from-primary/6 to-transparent p-5">
        <div className="text-xs text-muted-foreground">{r.amount === null ? 'Paid, amount to refund not decided' : 'Refund amount'}</div>
        <div className="text-3xl font-semibold tracking-tight tabular">{formatMoney(r.amount ?? r.paidAmount)}</div>
        <div className="mt-1 text-[13px] text-muted-foreground tabular">
          Paid for this seat: {formatMoney(r.paidAmount)} · {SOURCE_LABEL[r.source]}
        </div>
        {r.status === 'REQUESTED' && (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setAction({ kind: 'approve', refund: r })}>
              <Check /> Approve
            </Button>
            <Button size="sm" variant="destructive-outline" onClick={() => setAction({ kind: 'reject', refund: r })}>
              <X /> Reject
            </Button>
          </div>
        )}
        {r.status === 'FAILED' && (
          <Button size="sm" className="mt-4" onClick={() => setRetrying(true)}>
            <RotateCcw /> Retry refund
          </Button>
        )}
      </div>

      {r.status === 'PENDING' && !r.gatewayEnabled && (
        <Callout tone="warning" icon={<CircleAlert />} title="Waiting: refunds are switched off on the server">
          It is sent to Razorpay as soon as PAYMENT_REFUNDS_ENABLED is turned on.
        </Callout>
      )}
      {r.failureReason && r.status !== 'SUCCESSFUL' && (
        <Callout tone="danger" icon={<CircleAlert />} title={r.status === 'FAILED' ? 'The refund failed' : 'Last problem'}>
          {r.failureReason}
        </Callout>
      )}
      {r.reason && (
        <Callout title={r.source === 'USER_REQUEST' ? 'The student’s reason' : 'Reason'}>
          <span className="whitespace-pre-line">{r.reason}</span>
        </Callout>
      )}
      {r.rejectionReason && (
        <Callout tone="danger" title="Rejected because">
          {r.rejectionReason}
        </Callout>
      )}
      {r.adminNote && <Callout title="Internal note">{r.adminNote}</Callout>}

      <section>
        <SectionTitle>Booking</SectionTitle>
        <InfoGrid
          items={[
            {
              label: 'Booking',
              value: (
                <Link to={`/bookings?open=${r.bookingId}`} className="font-mono text-[13px] hover:text-primary hover:underline">
                  {r.bookingReference}
                </Link>
              ),
            },
            { label: 'Booking status', value: <StatusBadge status={r.bookingStatus} /> },
            {
              label: 'Study hall',
              value: (
                <Link to={`/studyhalls/${r.studyHallId}`} className="hover:text-primary hover:underline">
                  {r.studyHallName ?? `#${r.studyHallId}`}
                </Link>
              ),
            },
            { label: 'Seat', value: r.seatNumber, mono: true },
            { label: 'Period', value: `${formatDate(r.startDate)} → ${formatDate(r.endDate)}` },
            { label: 'Booked', value: formatDateTime(r.bookedAt) },
            { label: 'Cancelled', value: r.cancelledAt ? formatDateTime(r.cancelledAt) : null },
            { label: 'Cancellation reason', value: r.cancellationReason },
            { label: 'Booking total', value: formatMoney(r.bookingTotal) },
            { label: 'Discounts', value: discount > 0 ? `${formatMoney(discount)}${r.couponCode ? ` (coupon ${r.couponCode}: ${formatMoney(r.couponDiscount)})` : ''}` : 'None' },
          ]}
        />
      </section>

      <section>
        <SectionTitle>Student and partner</SectionTitle>
        <InfoGrid
          items={[
            {
              label: 'Student',
              value: (
                <Link to={`/users/${r.userId}`} className="hover:text-primary hover:underline">
                  {r.studentName ?? `Account #${r.userId}`}
                </Link>
              ),
            },
            { label: 'Contact', value: [r.studentPhone && formatPhone(r.studentPhone), r.studentEmail].filter(Boolean).join(' · ') },
            {
              label: 'Partner',
              value: (
                <Link to={`/vendors/${r.vendorId}`} className="hover:text-primary hover:underline">
                  {r.vendorName ?? `#${r.vendorId}`}
                </Link>
              ),
            },
          ]}
        />
      </section>

      <section>
        <SectionTitle>Payment</SectionTitle>
        <InfoGrid
          items={[
            { label: 'Payment', value: `#${r.paymentId}` },
            { label: 'Payment status', value: r.paymentStatus && <PaymentStatusBadge status={r.paymentStatus} /> },
            { label: 'Razorpay payment', value: r.gatewayPaymentId, copy: r.gatewayPaymentId ?? undefined, mono: true },
            { label: 'Razorpay refund', value: r.gatewayRefundId, copy: r.gatewayRefundId ?? undefined, mono: true },
            { label: 'Tries', value: r.attemptCount || null },
            { label: 'Completed', value: r.completedAt ? formatDateTime(r.completedAt) : null },
          ]}
        />
      </section>

      {!!r.history?.length && (
        <section>
          <SectionTitle>History</SectionTitle>
          <Timeline
            items={r.history.map((h, i) => ({
              id: i,
              tone: STEP_TONE[h.toStatus],
              icon: <CircleDot />,
              title: h.fromStatus === h.toStatus ? 'Update' : REFUND_META[h.toStatus].label,
              description: h.note ?? undefined,
              meta: `${humanize(h.actorType)}${h.actorId ? ` #${h.actorId}` : ''}`,
              time: h.at,
            }))}
          />
        </section>
      )}

      <RefundActionDialog action={action} onClose={() => setAction(null)} />
      <ConfirmDialog
        open={retrying}
        onOpenChange={setRetrying}
        title="Retry this refund?"
        description="SPACZ first asks Razorpay whether the earlier try went through, so the student is never paid twice."
        confirmLabel="Retry refund"
        pending={decide.isPending}
        onConfirm={() => decide.mutate({ kind: 'retry', id: r.id }, { onSettled: () => setRetrying(false) })}
      />
    </>
  );
}

export function RefundDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data: r, isLoading, error, refetch } = useRefund(id);
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            Refund
            {r && (
              <span className="inline-flex items-center gap-1 font-mono text-base font-medium text-muted-foreground">
                {r.refundReference} <CopyButton value={r.refundReference} label="Copy reference" />
              </span>
            )}
          </SheetTitle>
          <SheetDescription asChild>
            <div>{r ? <RefundStatusBadge status={r.status} /> : 'Loading refund…'}</div>
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          {isLoading ? <Skeleton className="h-72 rounded-xl" /> : error || !r ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Details r={r} />}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
