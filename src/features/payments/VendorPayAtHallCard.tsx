import { useState } from 'react';
import { Link } from 'react-router';
import { Store } from 'lucide-react';
import { usePaymentMode, useSetVendorPayAtHall, useVendorPayAtHall } from './api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label, Skeleton, Switch } from '@/components/ui/primitives';
import { Callout } from '@/components/shared/states';
import { RelativeTime } from '@/components/shared/layout-bits';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Per-vendor Pay at Hall switch. It applies under the platform-wide checkout methods. */
export function VendorPayAtHallCard({ vendorId, vendorName }: { vendorId: number; vendorName: string }) {
  const state = useVendorPayAtHall(vendorId);
  const mode = usePaymentMode();
  const set = useSetVendorPayAtHall(vendorId);
  const [pending, setPending] = useState<boolean | null>(null);
  const platformOff = mode.data === 'ONLINE_ONLY';
  const enabled = state.data?.enabled ?? true;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Store className="size-4 text-muted-foreground" /> Pay at Hall
          </CardTitle>
          <CardDescription>Let students book this partner’s halls and pay at the counter.</CardDescription>
        </div>
        {state.data && <Badge tone={enabled && !platformOff ? 'success' : 'neutral'}>{enabled ? (platformOff ? 'Off platform-wide' : 'Allowed') : 'Blocked'}</Badge>}
      </CardHeader>
      <CardContent className="space-y-3">
        {state.isLoading ? (
          <Skeleton className="h-12 rounded-xl" />
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <Label htmlFor={`pah-${vendorId}`}>Accept Pay at Hall</Label>
              <Switch id={`pah-${vendorId}`} checked={enabled} disabled={set.isPending || !!state.error} onCheckedChange={(v) => setPending(v)} />
            </div>
            {state.data?.changedAt ? (
              <p className="text-xs text-muted-foreground">
                Last changed <RelativeTime value={state.data.changedAt} />
                {state.data.changedBy ? ` by ${state.data.changedBy}` : ''}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Never changed: allowed by default.</p>
            )}
            {state.error ? <p className="text-xs text-destructive">Couldn’t read the current setting from the audit log.</p> : null}
            {platformOff && (
              <Callout tone="info">
                Pay at Hall is off for every hall in{' '}
                <Link to="/payments" className="font-medium text-primary hover:underline">
                  Payments
                </Link>
                , so this switch has no effect until it is turned back on there.
              </Callout>
            )}
          </>
        )}
      </CardContent>

      <Dialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{pending ? 'Allow' : 'Block'} Pay at Hall for {vendorName}?</DialogTitle>
            <DialogDescription>
              {pending
                ? 'Students can choose Pay at Hall for this partner’s study halls again.'
                : 'Students must pay online for this partner’s study halls. Open Pay at Hall codes can still be confirmed until they expire.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button variant={pending ? 'default' : 'destructive'} loading={set.isPending} onClick={() => pending !== null && set.mutate(pending, { onSettled: () => setPending(null) })}>
              {pending ? 'Allow' : 'Block'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
