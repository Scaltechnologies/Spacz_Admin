import { Link } from 'react-router';
import { ArrowUpRight, IndianRupee } from 'lucide-react';
import { useRevenueToday } from '@/features/insights/api';
import { ErrorState } from '@/components/shared/states';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/primitives';
import { formatMoney, formatNumber } from '@/lib/format';

/**
 * Today's revenue (IST business day) from the payment ledger: payments received minus refunds, plus SPACZ's
 * earnings on them (commission at each hall's / vendor's configured rate, platform charges and taxes).
 * Re-read every 15 seconds, so new bookings and payments appear without a reload.
 */
export function TodayRevenueCard() {
  const { data, isLoading, error, refetch, dataUpdatedAt } = useRevenueToday();
  const t = data?.totals;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-success/12 text-success [&_svg]:size-5">
            <IndianRupee aria-hidden />
          </div>
          <div>
            <div className="text-[13px] font-medium text-muted-foreground">Today’s Revenue</div>
            {isLoading ? (
              <Skeleton className="mt-2 h-9 w-40" />
            ) : error ? null : (
              <div className="mt-1 text-[32px] leading-none font-semibold tracking-tight tabular" aria-live="polite">
                {formatMoney(t?.net ?? 0)}
              </div>
            )}
            <div className="mt-2 text-xs text-muted-foreground">
              Payments received today minus refunds
              {dataUpdatedAt ? ` · updated ${new Date(dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}
            </div>
          </div>
        </div>
        <Link to="/transactions?preset=today" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          Today’s transactions <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>
      {error ? (
        <ErrorState compact error={error} onRetry={() => void refetch()} title="Today’s revenue is unavailable" />
      ) : (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
          <Figure label="Collected" value={t ? formatMoney(t.collected) : undefined} sub={t ? `${formatNumber(t.payments)} payments` : undefined} loading={isLoading} />
          <Figure label="Refunded" value={t ? formatMoney(t.refunded) : undefined} loading={isLoading} />
          <Figure label="SPACZ earnings" value={t ? formatMoney(t.spaczEarnings) : undefined} sub="Commission + fees + taxes" loading={isLoading} />
          <Figure label="Commission" value={t ? formatMoney(t.commission) : undefined} sub="At each hall’s / vendor’s rate" loading={isLoading} />
          <Figure label="Platform charges & taxes" value={t ? formatMoney(t.platformCharges + t.taxes) : undefined} loading={isLoading} />
        </dl>
      )}
    </Card>
  );
}

function Figure({ label, value, sub, loading }: { label: string; value?: string; sub?: string; loading?: boolean }) {
  return (
    <div className="rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-semibold tabular">{loading ? <Skeleton className="h-5 w-20" /> : (value ?? '—')}</dd>
      {sub && <dd className="text-xs text-muted-foreground">{sub}</dd>}
    </div>
  );
}
