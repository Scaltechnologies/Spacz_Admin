import { useState } from 'react';
import { ChevronDown, CreditCard, Store } from 'lucide-react';
import { usePaymentAuditEvents, useBookingPayments, type AdminPayment, type PaymentStatus } from './api';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/primitives';
import { ErrorState } from '@/components/shared/states';
import { InfoGrid, RelativeTime, SectionTitle, Timeline } from '@/components/shared/layout-bits';
import { formatDateTime, formatMoney, humanize } from '@/lib/format';
import type { Tone } from '@/lib/status';
import { cn } from '@/lib/utils';

const STATUS_TONE: Record<PaymentStatus, Tone> = {
  CREATED: 'neutral',
  PENDING: 'warning',
  PROCESSING: 'info',
  AWAITING_VENDOR_CONFIRMATION: 'warning',
  SUCCESS: 'success',
  FAILED: 'danger',
  CANCELLED: 'neutral',
  EXPIRED: 'neutral',
  REFUND_PENDING: 'orange',
  REFUNDED: 'violet',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={STATUS_TONE[status] ?? 'neutral'}>{status === 'AWAITING_VENDOR_CONFIRMATION' ? 'Awaiting partner' : humanize(status)}</Badge>;
}

/** All payments of a booking (newest first), with Razorpay attempts and the payment's audit trail. */
export function BookingPaymentsSection({ bookingId }: { bookingId: number }) {
  const { data, isLoading, error, refetch } = useBookingPayments(bookingId);
  return (
    <section>
      <SectionTitle>Payments</SectionTitle>
      {isLoading ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data?.length ? (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">No payment has been started for this booking.</p>
      ) : (
        <div className="space-y-3">
          {data.map((p, i) => (
            <PaymentCard key={p.paymentId} payment={p} defaultOpen={i === 0} />
          ))}
        </div>
      )}
    </section>
  );
}

function PaymentCard({ payment: p, defaultOpen }: { payment: AdminPayment; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const Icon = p.paymentMethod === 'ONLINE' ? CreditCard : Store;
  const lastAttempt = p.attempts?.[p.attempts.length - 1];
  return (
    <div className="rounded-xl border">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-3 p-3 text-left hover:bg-muted/40">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
            {formatMoney(Number(p.amount))} · {p.paymentMethod === 'ONLINE' ? 'Online' : 'Pay at Hall'}
            <PaymentStatusBadge status={p.status} />
          </span>
          <span className="text-xs text-muted-foreground">
            Payment #{p.paymentId} · <RelativeTime value={p.createdAt} />
          </span>
        </span>
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-4 border-t p-3">
          <InfoGrid
            items={[
              { label: 'Razorpay order', value: lastAttempt?.gatewayOrderId, copy: lastAttempt?.gatewayOrderId, mono: true },
              { label: 'Razorpay payment', value: lastAttempt?.gatewayPaymentId, copy: lastAttempt?.gatewayPaymentId, mono: true },
              { label: 'Attempts', value: p.attempts?.length || null },
              { label: 'Expires', value: p.expiresAt ? formatDateTime(p.expiresAt) : null },
              { label: 'Failure', value: p.failureReason, span: 2 },
              ...(p.gatewayRefundId || p.refundedAt
                ? [
                    { label: 'Refund id', value: p.gatewayRefundId, copy: p.gatewayRefundId, mono: true },
                    { label: 'Refunded', value: p.refundedAt ? formatDateTime(p.refundedAt) : null },
                  ]
                : []),
            ]}
          />
          <PaymentAudit paymentId={p.paymentId} />
        </div>
      )}
    </div>
  );
}

function PaymentAudit({ paymentId }: { paymentId: number }) {
  const { data, isLoading, error } = usePaymentAuditEvents(paymentId);
  if (isLoading) return <Skeleton className="h-16 rounded-lg" />;
  if (error) return <p className="text-xs text-destructive">Couldn’t load the audit trail.</p>;
  if (!data?.length) return null;
  return (
    <div>
      <div className="mb-2 text-xs font-medium text-muted-foreground">Audit trail</div>
      <Timeline
        items={data.map((e) => ({
          id: e.id,
          tone: e.newStatus === 'SUCCESS' ? 'success' : e.newStatus === 'FAILED' ? 'danger' : e.newStatus?.startsWith('REFUND') ? 'violet' : 'neutral',
          title: humanize(e.action),
          description: e.previousStatus || e.newStatus ? `${e.previousStatus ? humanize(e.previousStatus) : '—'} → ${e.newStatus ? humanize(e.newStatus) : '—'}` : undefined,
          meta: `${humanize(e.actorType)}${e.actorId ? ` #${e.actorId}` : ''}`,
          time: e.createdAt,
        }))}
      />
    </div>
  );
}
