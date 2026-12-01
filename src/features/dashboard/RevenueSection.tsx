import { useMemo } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, Banknote, Landmark, RotateCcw, Store, Wallet } from 'lucide-react';
import { useTransactionSummary, useTransactions } from '@/features/payments/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/primitives';
import { ErrorState } from '@/components/shared/states';
import { addDaysISO, datePreset, formatMoney, formatNumber, todayIST, toISODateIST } from '@/lib/format';

const DAYS = 30;
const TREND_SIZE = 1000;

interface DayPoint {
  date: string;
  label: string;
  ONLINE: number;
  PAY_AT_HALL: number;
}

function TrendTooltip({ active, payload, label }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  const online = payload.find((p) => p.dataKey === 'ONLINE')?.value ?? 0;
  const hall = payload.find((p) => p.dataKey === 'PAY_AT_HALL')?.value ?? 0;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium">{label}</div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Online</span>
        <span className="tabular">{formatMoney(online)}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-muted-foreground">Pay at Hall</span>
        <span className="tabular">{formatMoney(hall)}</span>
      </div>
      <div className="mt-1 flex justify-between gap-4 border-t pt-1 font-medium">
        <span>Total</span>
        <span className="tabular">{formatMoney(online + hall)}</span>
      </div>
    </div>
  );
}

function Figure({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: number | undefined; sub?: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground [&_svg]:size-3.5">
        {icon} {label}
      </div>
      <div className="mt-1 text-xl font-semibold tracking-tight tabular">{formatMoney(value ?? 0)}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

/**
 * Revenue from the transaction ledger: only money that actually arrived (Razorpay captures and
 * vendor-confirmed Pay at Hall), never pending bookings.
 */
export function RevenueSection() {
  const month = datePreset('month');
  const today = todayIST();
  const trendFrom = addDaysISO(today, -(DAYS - 1));
  const monthSummary = useTransactionSummary({ from: month.from, to: month.to });
  const allTime = useTransactionSummary({});
  const trend = useTransactions({ type: 'PAYMENT', status: 'SUCCESS', from: trendFrom, to: today, page: 0, size: TREND_SIZE, sort: 'occurredAt,asc' });

  const points = useMemo<DayPoint[]>(() => {
    const byDay = new Map<string, DayPoint>();
    for (let i = 0; i < DAYS; i++) {
      const d = addDaysISO(trendFrom, i);
      const [, m, day] = d.split('-');
      byDay.set(d, { date: d, label: `${Number(day)}/${Number(m)}`, ONLINE: 0, PAY_AT_HALL: 0 });
    }
    for (const t of trend.data?.content ?? []) {
      const p = byDay.get(toISODateIST(new Date(t.occurredAt)));
      if (p && t.paymentMethod) p[t.paymentMethod] += Number(t.amount) || 0;
    }
    return [...byDay.values()];
  }, [trend.data, trendFrom]);

  const m = monthSummary.data;
  const a = allTime.data;
  const truncated = (trend.data?.totalElements ?? 0) > TREND_SIZE;

  if (monthSummary.error && allTime.error) {
    return (
      <Card>
        <ErrorState compact error={monthSummary.error} onRetry={() => (void monthSummary.refetch(), void allTime.refetch())} title="Revenue unavailable" />
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Revenue</CardTitle>
          <CardDescription>Money actually received, from the transaction ledger. Pending and unpaid bookings are not counted.</CardDescription>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to="/transactions?preset=month">
            Transactions <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        {monthSummary.isLoading ? (
          <Skeleton className="h-24 rounded-xl" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Figure icon={<Banknote />} label="Collected this month" value={m?.collected} sub={m && `${formatNumber(m.paymentCount)} payments`} />
            <Figure icon={<Wallet />} label="Net this month" value={m?.net} sub="After refunds" />
            <Figure icon={<Landmark />} label="Online this month" value={m?.collectedByMethod?.ONLINE} />
            <Figure icon={<Store />} label="Pay at Hall this month" value={m?.collectedByMethod?.PAY_AT_HALL} />
            <Figure icon={<RotateCcw />} label="Net all time" value={a?.net} sub={a && `${formatMoney(a.refunded)} refunded, ${formatMoney(a.refundPending)} pending`} />
          </div>
        )}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Daily collections, last {DAYS} days (IST)</span>
            <span className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-[var(--chart-1)]" aria-hidden /> Online
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-[var(--chart-3)]" aria-hidden /> Pay at Hall
              </span>
            </span>
          </div>
          {trend.isLoading ? (
            <Skeleton className="h-[220px] rounded-xl" />
          ) : trend.error ? (
            <ErrorState compact error={trend.error} onRetry={() => void trend.refetch()} title="Trend unavailable" />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
                  <YAxis
                    width={56}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                    tickFormatter={(v: number) => formatMoney(v, { compact: true })}
                  />
                  <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.5 }} content={<TrendTooltip />} />
                  <Bar dataKey="ONLINE" stackId="r" fill="var(--chart-1)" isAnimationActive={false} />
                  <Bar dataKey="PAY_AT_HALL" stackId="r" fill="var(--chart-3)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {truncated && <p className="mt-1 text-xs text-muted-foreground">Showing the first {formatNumber(TREND_SIZE)} payments of the period.</p>}
          {!trend.isLoading && !trend.error && points.every((p) => p.ONLINE + p.PAY_AT_HALL === 0) && (
            <p className="mt-1 text-xs text-muted-foreground">No payments in the last {DAYS} days.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
