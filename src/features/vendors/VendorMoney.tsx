import { useState } from 'react';
import { Link } from 'react-router';
import { Banknote, Clock, HandCoins, Hourglass, Info, Store, TrendingUp, Wallet } from 'lucide-react';
import { useVendorWallet, useVendorWalletEntries } from '@/features/withdrawals/api';
import { useSetPayAtHall } from '@/features/payments/api';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Callout, EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton, Switch } from '@/components/ui/primitives';
import { formatDateTime, formatMoney, formatNumber, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { VendorProfile } from '@/lib/api/types';

const BLOCKED: Record<string, string> = {
  VENDOR_NOT_APPROVED: 'Partner is not approved',
  WITHDRAWAL_IN_PROGRESS: 'A withdrawal is already open',
  BELOW_MINIMUM: 'Balance is below the minimum withdrawal',
  NO_PAYOUT_ACCOUNT: 'No payout account added',
};

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground [&_svg]:size-3.5">
        {icon} {label}
      </div>
      <div className="mt-1 text-xl font-semibold tabular">{formatMoney(value)}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** Wallet balance + statement for one partner (GET /api/admin/vendors/{id}/wallet[/entries]). */
export function VendorWallet({ vendorId }: { vendorId: number }) {
  const wallet = useVendorWallet(vendorId);
  const [page, setPage] = useState(0);
  const entries = useVendorWalletEntries(vendorId, { page, size: 20 });
  const w = wallet.data;

  return (
    <div className="space-y-4">
      {wallet.isLoading ? (
        <Skeleton className="h-32 rounded-2xl" />
      ) : wallet.error ? (
        <Card>
          <ErrorState compact error={wallet.error} onRetry={() => void wallet.refetch()} title="Wallet unavailable" />
        </Card>
      ) : w ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="size-4 text-muted-foreground" aria-hidden /> Wallet
              </CardTitle>
              <CardDescription>
                Online earnings stay on hold for {formatNumber(w.settlementHoldHours)} h before they can be withdrawn. Withdrawals: {formatMoney(w.minWithdrawalAmount)} –{' '}
                {formatMoney(w.maxWithdrawalAmount)}.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <Stat icon={<Banknote />} label="Available" value={w.availableBalance} />
              <Stat icon={<Hourglass />} label="On hold" value={w.pendingBalance} />
              <Stat icon={<HandCoins />} label="In withdrawal" value={w.inWithdrawal} />
              <Stat icon={<TrendingUp />} label="Earned (all time)" value={w.totalEarned} />
              <Stat icon={<Wallet />} label="Paid out (all time)" value={w.totalWithdrawn} />
            </div>
            {w.openWithdrawal ? (
              <Callout tone="warning" icon={<Clock className="text-amber-600" />} title={`Open withdrawal ${w.openWithdrawal.reference}`}>
                {formatMoney(w.openWithdrawal.amount)} to {w.openWithdrawal.payoutDisplayName ?? 'payout account'} · <StatusBadge status={w.openWithdrawal.status} />{' '}
                <Link to={`/withdrawals?open=${w.openWithdrawal.id}`} className="font-medium text-primary hover:underline">
                  Review
                </Link>
              </Callout>
            ) : (
              !w.canWithdraw &&
              w.withdrawBlockedReason && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Info className="size-3.5" aria-hidden /> Can’t withdraw now: {BLOCKED[w.withdrawBlockedReason] ?? humanize(w.withdrawBlockedReason)}
                </p>
              )
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Statement</CardTitle>
        </CardHeader>
        <CardContent>
          {entries.isLoading ? (
            <Skeleton className="h-40 rounded-xl" />
          ) : entries.error ? (
            <ErrorState compact error={entries.error} onRetry={() => void entries.refetch()} />
          ) : !entries.data?.content.length ? (
            <EmptyState icon={<Wallet className="size-6" />} title="No wallet activity yet" description="Online bookings at this partner’s halls credit the wallet." />
          ) : (
            <>
              <ul className="divide-y">
                {entries.data.content.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium">{e.description ?? humanize(e.type)}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTime(e.createdAt)}
                        {e.bookingReference && (
                          <>
                            {' · '}
                            <Link to={`/bookings?open=${e.bookingId}`} className="font-mono hover:text-primary hover:underline">
                              {e.bookingReference}
                            </Link>
                          </>
                        )}
                        {e.pending && e.availableAt && ` · withdrawable ${formatDateTime(e.availableAt)}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {e.pending && <Badge tone="warning">On hold</Badge>}
                      <span className={cn('font-semibold tabular', e.amount < 0 ? 'text-destructive' : 'text-success')}>
                        {e.amount < 0 ? '−' : '+'}
                        {formatMoney(Math.abs(e.amount))}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {entries.data.totalPages > 1 && (
                <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  Page {page + 1} of {entries.data.totalPages}
                  <Button size="sm" variant="outline" disabled={entries.data.first} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={entries.data.last} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Admin switch: may students choose Pay at Hall at this partner's halls? */
export function PayAtHallCard({ profile, label }: { profile: VendorProfile; label: string }) {
  const toggle = useSetPayAtHall();
  const [pending, setPending] = useState<boolean | null>(null);
  const known = typeof profile.payAtHallEnabled === 'boolean';
  const enabled = profile.payAtHallEnabled ?? true;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Store className="size-4 text-muted-foreground" aria-hidden /> Pay at Hall
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-4">
          <span className="text-sm">
            <span className="block font-medium">{known ? (enabled ? 'Allowed' : 'Switched off') : 'Allowed (default)'}</span>
            <span className="block text-xs text-muted-foreground">Students can reserve and pay at the counter. Turn off for partners with repeated no-shows or disputes.</span>
          </span>
          <Switch checked={enabled} disabled={toggle.isPending} onCheckedChange={(v) => setPending(v)} aria-label="Allow Pay at Hall" />
        </label>
        {!known && <p className="text-xs text-muted-foreground">The current setting isn’t reported by this backend version; changes still apply.</p>}
      </CardContent>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending ? 'Allow Pay at Hall?' : 'Switch off Pay at Hall?'}
        description={
          pending
            ? `Students will be able to choose Pay at Hall at ${label}'s study halls again (if the platform payment mode allows it).`
            : `New bookings at ${label}'s halls must be paid online. Open Pay at Hall sessions are not affected.`
        }
        confirmLabel={pending ? 'Allow' : 'Switch off'}
        destructive={pending === false}
        pending={toggle.isPending}
        onConfirm={() => toggle.mutate({ vendorId: profile.vendorId, enabled: !!pending, label }, { onSettled: () => setPending(null) })}
      />
    </Card>
  );
}
