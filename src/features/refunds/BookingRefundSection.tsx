import { useState } from 'react';
import { Link } from 'react-router';
import { Undo2 } from 'lucide-react';
import { useRefundEligibility } from './api';
import { RefundActionDialog, type RefundAction } from './RefundDialogs';
import { RefundStatusBadge } from './RefundDrawer';
import { SectionTitle } from '@/components/shared/layout-bits';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import type { Booking } from '@/lib/api/types';

/** On a cancelled booking: its refund, or whether one can be started and why not. */
export function BookingRefundSection({ booking }: { booking: Booking }) {
  const cancelled = booking.status === 'CANCELLED';
  const { data, isLoading, error } = useRefundEligibility(booking.id, cancelled);
  const [action, setAction] = useState<RefundAction | null>(null);
  if (!cancelled) return null;
  return (
    <section>
      <SectionTitle>Refund</SectionTitle>
      {isLoading ? (
        <Skeleton className="h-14 rounded-xl" />
      ) : error || !data ? (
        <p className="text-sm text-destructive">Couldn’t load the refund.</p>
      ) : (
        <div className="space-y-3 rounded-xl border p-3 text-sm">
          {data.refund && (
            <Link to={`/refunds?open=${data.refund.id}`} className="flex items-center justify-between gap-2 hover:text-primary">
              <span className="font-mono text-[13px]">{data.refund.refundReference}</span>
              <RefundStatusBadge status={data.refund.status} />
            </Link>
          )}
          {data.eligible ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAction({ kind: 'initiate', bookingId: booking.id, bookingReference: booking.bookingReference, maxAmount: Number(data.maxAmount), ruleMissed: data.outsideRules ? data.message : null })}
            >
              <Undo2 /> Refund this booking
            </Button>
          ) : (
            !data.refund && <p className="text-muted-foreground">{data.message}</p>
          )}
        </div>
      )}
      <RefundActionDialog action={action} onClose={() => setAction(null)} />
    </section>
  );
}
