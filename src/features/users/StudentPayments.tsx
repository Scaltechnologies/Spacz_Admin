import { Link } from 'react-router';
import { ArrowRight, Receipt } from 'lucide-react';
import { useTransactionSummary, useTransactions } from '@/features/payments/api';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';

/** A student's money on SPACZ: totals and latest ledger rows (payments and refunds). */
export function StudentPayments({ userId }: { userId: number }) {
  const summary = useTransactionSummary({ userId });
  const list = useTransactions({ userId, page: 0, size: 10, sort: 'occurredAt,desc' });
  const s = summary.data;
  return (
    <div className="space-y-5">
      {summary.isLoading ? (
        <Skeleton className="h-20 rounded-xl" />
      ) : summary.error ? (
        <ErrorState compact error={summary.error} onRetry={() => void summary.refetch()} />
      ) : s ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Paid', value: s.collected, sub: `${formatNumber(s.paymentCount)} payments` },
            { label: 'Refunded', value: s.refunded + s.refundPending, sub: s.refundPending ? `${formatMoney(s.refundPending)} still pending` : `${formatNumber(s.refundCount)} refunds` },
            { label: 'Net spent', value: s.net },
          ].map((f) => (
            <div key={f.label} className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">{f.label}</div>
              <div className="mt-1 text-xl font-semibold tabular">{formatMoney(f.value)}</div>
              {f.sub && <div className="text-xs text-muted-foreground">{f.sub}</div>}
            </div>
          ))}
        </div>
      ) : null}
      {list.isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : list.error ? (
        <ErrorState compact error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data?.content.length ? (
        <EmptyState icon={<Receipt className="size-6" />} title="No payments yet" description="Payments and refunds for this student’s bookings appear here." />
      ) : (
        <>
          <ul className="divide-y rounded-xl border">
            {list.data.content.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <Link to={`/transactions?open=${t.id}&userId=${userId}`} className="font-mono text-[12.5px] hover:text-primary hover:underline">
                    {t.transactionReference}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {t.type === 'REFUND' ? 'Refund' : 'Payment'} · {t.bookingReference ?? '—'} · {formatDateTime(t.occurredAt)}
                  </span>
                </span>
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
          {list.data.totalElements > list.data.content.length && (
            <Button variant="link" asChild className="px-0">
              <Link to={`/transactions?userId=${userId}`}>
                All {formatNumber(list.data.totalElements)} transactions <ArrowRight />
              </Link>
            </Button>
          )}
        </>
      )}
    </div>
  );
}
