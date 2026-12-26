import { useState } from 'react';
import { Link } from 'react-router';
import { useRedemptions, COUPON_STATE_META, REDEMPTION_META, type Coupon, type CouponState, type RedemptionListParams, type RedemptionStatus } from './api';
import { Segmented } from '@/components/data-table/toolbar';
import { ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { formatDateTime, formatMoney, formatPhone, pluralize } from '@/lib/format';

export function CouponStateBadge({ state }: { state: CouponState }) {
  const m = COUPON_STATE_META[state] ?? { label: state, tone: 'neutral' as const };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function discountText(c: Pick<Coupon, 'discountType' | 'discountValue' | 'maxDiscount'>) {
  if (c.discountType === 'FIXED') return `${formatMoney(c.discountValue)} off`;
  return `${Number(c.discountValue)}% off${c.maxDiscount ? `, up to ${formatMoney(c.maxDiscount)}` : ''}`;
}

/** Who used a coupon, on which booking, for how much. Paged by the server. */
export function RedemptionHistory({ filter, showCoupon }: { filter: Pick<RedemptionListParams, 'couponId' | 'userId'>; showCoupon?: boolean }) {
  const [status, setStatus] = useState<RedemptionStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(0);
  const { data, isLoading, error, refetch } = useRedemptions({ ...filter, status: status === 'ALL' ? undefined : status, page, size: 10 });
  return (
    <div className="space-y-3">
      <Segmented
        label="Redemption status"
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(0);
        }}
        options={[{ value: 'ALL', label: 'All' }, ...(['REDEEMED', 'RESERVED', 'RELEASED'] as const).map((s) => ({ value: s, label: REDEMPTION_META[s].label }))]}
      />
      {isLoading ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data?.content.length ? (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">No uses to show.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {data.content.map((r) => (
            <li key={r.id} className="space-y-1.5 p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/users/${r.userId}`} className="font-medium hover:text-primary hover:underline">
                  {r.studentName ?? `Account #${r.userId}`}
                </Link>
                {r.studentPhone && <span className="text-xs text-muted-foreground">{formatPhone(r.studentPhone)}</span>}
                {showCoupon && <code className="font-mono text-xs">{r.couponCode}</code>}
                <span className="ml-auto">
                  <Badge tone={REDEMPTION_META[r.status].tone}>{REDEMPTION_META[r.status].label}</Badge>
                </span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-[13px]">
                <Link to={`/bookings?open=${r.bookingId}`} className="font-mono text-muted-foreground hover:text-primary hover:underline">
                  {r.bookingReference}
                </Link>
                <span className="tabular">
                  {formatMoney(r.originalAmount)} − <span className="font-semibold text-success">{formatMoney(r.discountAmount)}</span> = {formatMoney(r.finalAmount)}
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                {r.studyHallName} · {formatDateTime(r.redeemedAt ?? r.releasedAt ?? r.reservedAt)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{pluralize(data.totalElements, 'use')}</span>
          <span className="flex gap-2">
            <Button variant="outline" size="sm" disabled={data.first} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={data.last} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
