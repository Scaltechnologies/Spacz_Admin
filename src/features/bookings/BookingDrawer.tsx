import { useState } from 'react';
import { Link } from 'react-router';
import { CalendarCheck, CheckCircle2, CircleDollarSign, Clock, Info, Library, ShieldCheck, Tag, UserRound, XCircle } from 'lucide-react';
import { useBooking } from './api';
import { useBookingHistory, useBookingPayments, useConfirmBooking } from '@/features/payments/api';
import { StudentName, useUserNames } from '@/features/users/names';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/input';
import { Label, Skeleton } from '@/components/ui/primitives';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { CopyButton } from '@/components/shared/CopyButton';
import { Callout, ErrorState } from '@/components/shared/states';
import { InfoGrid, SectionTitle, Timeline, type TimelineEntry } from '@/components/shared/layout-bits';
import { useNow } from '@/hooks';
import { REFUNDS_ENABLED, REFUNDS_UNAVAILABLE_MESSAGE, REFUNDS_UNAVAILABLE_TITLE } from '@/lib/features';
import { formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';
import { isApiError } from '@/lib/api/errors';
import type { AdminPayment, Booking, BookingHistory } from '@/lib/api/types';

export function HoldCountdown({ until }: { until: string }) {
  const now = useNow(1000);
  const ms = new Date(until).getTime() - now;
  if (ms <= 0) return <span className="text-xs text-muted-foreground">Hold expired</span>;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return (
    <span className="inline-flex items-center gap-1 text-xs text-amber-700 tabular dark:text-amber-300">
      <Clock className="size-3" aria-hidden />
      {m}:{String(s).padStart(2, '0')} left
    </span>
  );
}

/** Fallback timeline from the booking's own timestamps (older backends without /history). */
function basicTimeline(b: Booking): TimelineEntry[] {
  const items: TimelineEntry[] = [
    { id: 'created', tone: 'warning', icon: <CalendarCheck />, title: 'Seat held', description: b.holdExpiresAt ? `Hold until ${formatDateTime(b.holdExpiresAt)}` : undefined, time: b.createdAt },
  ];
  if (b.confirmedAt) items.push({ id: 'confirmed', tone: 'success', icon: <CircleDollarSign />, title: 'Confirmed', time: b.confirmedAt });
  if (b.cancelledAt) items.push({ id: 'cancelled', tone: 'danger', icon: <XCircle />, title: 'Cancelled', description: b.cancellationReason ?? undefined, time: b.cancelledAt });
  if (b.status === 'EXPIRED') items.push({ id: 'expired', tone: 'neutral', icon: <Clock />, title: 'Hold expired without confirmation', time: b.holdExpiresAt });
  if (b.status === 'COMPLETED') items.push({ id: 'completed', tone: 'info', icon: <CalendarCheck />, title: `Completed (period ended ${formatDate(b.endDate)})` });
  return items;
}

const TONE: Record<string, TimelineEntry['tone']> = { CONFIRMED: 'success', CANCELLED: 'danger', EXPIRED: 'neutral', COMPLETED: 'info', PENDING: 'warning' };

/** Status changes from GET /api/admin/bookings/{id}/history: who, when and why. */
function historyTimeline(h: BookingHistory): TimelineEntry[] {
  return h.statusHistory.map((c, i) => ({
    id: `s${i}`,
    tone: TONE[c.toStatus] ?? 'neutral',
    icon: c.toStatus === 'CONFIRMED' ? <CircleDollarSign /> : c.toStatus === 'CANCELLED' ? <XCircle /> : c.actorType === 'ADMIN' ? <ShieldCheck /> : <CalendarCheck />,
    title: c.fromStatus ? `${humanize(c.fromStatus)} → ${humanize(c.toStatus)}` : `Created as ${humanize(c.toStatus)}`,
    description: [c.actorType && `by ${humanize(c.actorType)}${c.actorId ? ` #${c.actorId}` : ''}`, c.reason].filter(Boolean).join(' · ') || undefined,
    time: c.at,
  }));
}

function PaymentsSection({ payments }: { payments: AdminPayment[] }) {
  if (!payments.length) return <p className="text-sm text-muted-foreground">No payment was started for this booking.</p>;
  return (
    <div className="space-y-3">
      {payments.map((p) => (
        <div key={p.paymentId} className="rounded-xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone={p.paymentMethod === 'ONLINE' ? 'info' : 'orange'}>{p.paymentMethod === 'ONLINE' ? 'Online' : 'Pay at Hall'}</Badge>
              <StatusBadge status={p.status} />
            </div>
            <span className="font-semibold tabular">{formatMoney(p.amount)}</span>
          </div>
          <div className="mt-2 grid gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
            <span>Payment #{p.paymentId}</span>
            <span>Started {formatDateTime(p.createdAt)}</span>
            {p.failureReason && <span className="text-destructive sm:col-span-2">{p.failureReason}</span>}
            {p.gatewayRefundId && (
              <span className="sm:col-span-2">
                Refund <span className="font-mono">{p.gatewayRefundId}</span>
                {p.refundedAt && ` on ${formatDateTime(p.refundedAt)}`}
              </span>
            )}
          </div>
          {!!p.attempts?.length && (
            <ol className="mt-3 space-y-1 border-t pt-2 text-xs">
              {p.attempts.map((a) => (
                <li key={a.attemptNumber} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Attempt {a.attemptNumber} · <span className="font-mono">{a.gatewayPaymentId ?? a.gatewayOrderId ?? '—'}</span>
                    {a.failureReason && <span className="text-destructive"> · {a.failureReason}</span>}
                  </span>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}
    </div>
  );
}

function ConfirmOverrideDialog({ booking, open, onOpenChange }: { booking: Booking; open: boolean; onOpenChange: (o: boolean) => void }) {
  const confirm = useConfirmBooking();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const r = reason.trim();
    if (!r) return setError('Say why you are confirming without an in-app payment.');
    if (r.length > 440) return setError('Keep it under 440 characters.');
    confirm.mutate(
      { bookingId: booking.id, reason: r },
      {
        onSuccess: () => {
          setReason('');
          onOpenChange(false);
        },
        onError: (e) => isApiError(e) && setError(e.message),
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !confirm.isPending && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm {booking.bookingReference} manually?</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2">
              <p>
                Use this only when the student paid outside the app. The seat is confirmed for {formatDate(booking.startDate)} → {formatDate(booking.endDate)}, but{' '}
                <strong>no transaction is recorded</strong> because no money moved through SPACZ.
              </p>
            </div>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="confirm-reason">
            Reason <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id="confirm-reason"
            rows={3}
            maxLength={440}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            placeholder="Paid ₹1,500 in cash at the counter; receipt #4411"
            aria-invalid={!!error}
          />
          <p className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{error ?? 'Stored in the booking history with your admin ID.'}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={confirm.isPending}>
            Cancel
          </Button>
          <Button variant="success" onClick={submit} loading={confirm.isPending}>
            {!confirm.isPending && <CheckCircle2 />} Confirm booking
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BookingDrawer({ bookingId, initial, onClose }: { bookingId: number | null; initial?: Booking; onClose: () => void }) {
  const { data: b, isLoading, error, refetch } = useBooking(bookingId, initial);
  const payments = useBookingPayments(bookingId);
  const history = useBookingHistory(bookingId);
  const { names } = useUserNames([b?.userId]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const hasBreakdown = b && (b.discountAmount || b.platformCharges || b.taxes || (b.baseAmount != null && b.baseAmount !== b.totalPrice));

  return (
    <Sheet open={bookingId !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            Booking
            {b && (
              <span className="inline-flex items-center gap-1 font-mono text-base font-medium text-muted-foreground">
                {b.bookingReference} <CopyButton value={b.bookingReference} label="Copy reference" />
              </span>
            )}
          </SheetTitle>
          <SheetDescription>{b ? <StatusBadge status={b.status} /> : 'Loading booking…'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-6 w-1/2" />
              <Skeleton className="h-40 rounded-xl" />
            </div>
          ) : !b ? (
            // A failed background refresh keeps showing the last good copy; only an empty drawer shows the error.
            <ErrorState error={error} onRetry={() => void refetch()} />
          ) : (
            <>
              <div className="rounded-2xl border bg-gradient-to-br from-primary/6 to-transparent p-5">
                <div className="text-xs text-muted-foreground">Total</div>
                <div className="text-3xl font-semibold tracking-tight tabular">{formatMoney(b.totalPrice)}</div>
                <div className="mt-1 text-[13px] text-muted-foreground tabular">
                  {b.units} {b.plan === 'MONTHLY' ? (b.units === 1 ? 'month' : 'months') : b.units === 1 ? 'day' : 'days'} × {formatMoney(b.unitPrice)}
                </div>
                {hasBreakdown && (
                  <dl className="mt-3 space-y-1 border-t pt-3 text-[13px] tabular">
                    {b.baseAmount != null && (
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Seat price</dt>
                        <dd>{formatMoney(b.baseAmount)}</dd>
                      </div>
                    )}
                    {!!b.discountAmount && (
                      <div className="flex justify-between text-success">
                        <dt className="inline-flex items-center gap-1">
                          <Tag className="size-3" aria-hidden /> {b.offerTitle ?? 'Offer'}
                        </dt>
                        <dd>−{formatMoney(b.discountAmount)}</dd>
                      </div>
                    )}
                    {!!b.platformCharges && (
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Platform charges</dt>
                        <dd>{formatMoney(b.platformCharges)}</dd>
                      </div>
                    )}
                    {!!b.taxes && (
                      <div className="flex justify-between">
                        <dt className="text-muted-foreground">Taxes</dt>
                        <dd>{formatMoney(b.taxes)}</dd>
                      </div>
                    )}
                  </dl>
                )}
                {b.status === 'PENDING' && b.holdExpiresAt && (
                  <div className="mt-2">
                    <HoldCountdown until={b.holdExpiresAt} />
                  </div>
                )}
              </div>

              {b.status === 'PENDING' && (
                <Callout tone="warning" icon={<Info className="text-amber-600" />} title="Waiting for payment">
                  <p>The booking confirms automatically when the student’s payment succeeds.</p>
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => setConfirmOpen(true)}>
                    <CheckCircle2 /> Confirm manually…
                  </Button>
                </Callout>
              )}

              <section>
                <SectionTitle>Details</SectionTitle>
                <InfoGrid
                  items={[
                    {
                      label: 'Student',
                      value: names.get(b.userId) ? (
                        <StudentName userId={b.userId} summary={names.get(b.userId)} showContact />
                      ) : (
                        <Link to={`/users/${b.userId}`} className="inline-flex items-center gap-1 hover:text-primary hover:underline">
                          <UserRound className="size-3.5" aria-hidden /> Account #{b.userId}
                        </Link>
                      ),
                    },
                    {
                      label: 'Study hall',
                      value: (
                        <Link to={`/studyhalls/${b.studyHallId}`} className="inline-flex items-center gap-1 hover:text-primary hover:underline">
                          <Library className="size-3.5" aria-hidden /> {b.studyHallName ?? `#${b.studyHallId}`}
                          {b.studyHallCity && <span className="text-muted-foreground">· {b.studyHallCity}</span>}
                        </Link>
                      ),
                    },
                    { label: 'Seat', value: b.seatNumber, mono: true },
                    { label: 'Exam', value: b.programName },
                    { label: 'Plan', value: humanize(b.plan) },
                    { label: 'Period', value: `${formatDate(b.startDate)} → ${formatDate(b.endDate)}` },
                    { label: 'Booking ID', value: `#${b.id}`, copy: b.id, mono: true },
                    { label: 'Created', value: formatDateTime(b.createdAt) },
                  ]}
                />
              </section>

              {b.cancellationReason && (
                <Callout tone="danger" icon={<XCircle className="text-destructive" />} title="Cancellation reason">
                  {b.cancellationReason}
                </Callout>
              )}

              <section>
                <SectionTitle>Payments</SectionTitle>
                {payments.isLoading ? (
                  <Skeleton className="h-20 rounded-xl" />
                ) : payments.error ? (
                  <ErrorState compact error={payments.error} onRetry={() => void payments.refetch()} title="Payments unavailable" />
                ) : (
                  <PaymentsSection payments={payments.data ?? []} />
                )}
              </section>

              {!!history.data?.transactions?.length && (
                <section>
                  <SectionTitle>Money moved</SectionTitle>
                  <ul className="divide-y rounded-xl border text-sm">
                    {history.data.transactions.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-2 px-3 py-2">
                        <Link to={`/transactions?open=${t.id}`} className="font-mono text-[12.5px] hover:text-primary hover:underline">
                          {t.transactionReference}
                        </Link>
                        <span className="flex items-center gap-2">
                          <StatusBadge status={t.status} />
                          <span className="font-medium tabular">
                            {t.type === 'REFUND' ? '−' : ''}
                            {formatMoney(t.amount)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section>
                <SectionTitle>Status history</SectionTitle>
                {history.data?.statusHistory?.length ? <Timeline items={historyTimeline(history.data)} /> : <Timeline items={basicTimeline(b)} />}
              </section>

              {(b.status === 'CANCELLED' || b.status === 'CONFIRMED') && !REFUNDS_ENABLED && (
                <Callout tone="warning" icon={<Info className="text-warning" />} title={REFUNDS_UNAVAILABLE_TITLE}>
                  {REFUNDS_UNAVAILABLE_MESSAGE}
                </Callout>
              )}
              {(b.status === 'CANCELLED' || b.status === 'CONFIRMED') && REFUNDS_ENABLED && (
                <Callout tone="info" icon={<Info className="text-info" />}>
                  Refunds for cancelled <em>confirmed</em> bookings are not automated: issue them from the Razorpay dashboard. Late or duplicate online payments are refunded
                  automatically and show here as <strong>Refund pending → Refunded</strong>.
                </Callout>
              )}
              <ConfirmOverrideDialog booking={b} open={confirmOpen} onOpenChange={setConfirmOpen} />
            </>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
