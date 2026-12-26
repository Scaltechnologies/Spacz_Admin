import { useState } from 'react';
import { useOffersForStacking, useSetOfferStacking, type StackableOffer } from './api';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label, Skeleton, Switch } from '@/components/ui/primitives';
import { formatMoney } from '@/lib/format';

const discount = (o: StackableOffer) =>
  o.discountType === 'FLAT' ? `${formatMoney(o.discountValue)} off` : `${Number(o.discountValue)}% off${o.maxDiscount ? `, up to ${formatMoney(o.maxDiscount)}` : ''}`;

/** Which automatic offers a coupon may be added on top of. Every offer starts as "no". */
export function OfferStackingCard() {
  const { data, isLoading, error, refetch } = useOffersForStacking();
  const setStacking = useSetOfferStacking();
  const [confirm, setConfirm] = useState<StackableOffer | null>(null);
  return (
    <Card className="mt-6">
      <CardHeader>
        <div>
          <CardTitle>Coupons together with automatic offers</CardTitle>
          <CardDescription>
            Off: a student gets the coupon or the offer, whichever saves more. On: the coupon is taken off the price after the offer. Bookings already made keep
            their price.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-16 rounded-xl" />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !data?.content.length ? (
          <p className="text-sm text-muted-foreground">There are no automatic offers.</p>
        ) : (
          <ul className="divide-y">
            {data.content.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <Label htmlFor={`stack-${o.id}`} className="text-sm">
                    <span className="truncate">{o.title}</span> <Badge tone={o.live ? 'success' : 'neutral'}>{o.live ? 'Live' : 'Not live'}</Badge>
                  </Label>
                  <p className="mt-1 text-xs text-muted-foreground">{discount(o)}</p>
                </div>
                <Switch
                  id={`stack-${o.id}`}
                  checked={o.couponStackingAllowed}
                  disabled={setStacking.isPending}
                  onCheckedChange={(allowed) => (allowed ? setConfirm(o) : setStacking.mutate({ offer: o, allowed }))}
                />
              </li>
            ))}
          </ul>
        )}
        {data && data.totalElements > data.content.length && (
          <p className="mt-3 text-xs text-muted-foreground">Showing the first {data.content.length} of {data.totalElements} offers.</p>
        )}
      </CardContent>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Allow coupons on top of “${confirm?.title}”?`}
        description="Students can then use both discounts on one booking."
        confirmLabel="Allow both"
        pending={setStacking.isPending}
        onConfirm={() => confirm && setStacking.mutate({ offer: confirm, allowed: true }, { onSettled: () => setConfirm(null) })}
      />
    </Card>
  );
}
