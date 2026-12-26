import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { CircleAlert, SlidersHorizontal, Undo2, X } from 'lucide-react';
import { REFUND_META, REFUND_STATUSES, SOURCE_LABEL, useRefunds, useRefundSummary, type Refund, type RefundSource, type RefundStatus } from './api';
import { RefundDrawer, RefundStatusBadge } from './RefundDrawer';
import { RefundRulesSheet } from './RefundRulesSheet';
import { DataTable } from '@/components/data-table/DataTable';
import { FilterSelect, SearchInput, Segmented } from '@/components/data-table/toolbar';
import { PageHeader, StatPill } from '@/components/shared/layout-bits';
import { Callout, EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/primitives';
import { useUrlSearch, useUrlState } from '@/hooks';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SOURCES = Object.keys(SOURCE_LABEL) as RefundSource[];

export default function RefundsPage() {
  const url = useUrlState();
  const search = useUrlSearch('q');
  const status = url.getEnum<RefundStatus>('status', REFUND_STATUSES);
  const source = url.getEnum<RefundSource>('source', SOURCES);
  const from = ISO_DATE.test(url.get('from')) ? url.get('from') : undefined;
  const to = ISO_DATE.test(url.get('to')) ? url.get('to') : undefined;
  const page = url.getInt('page', 0, { min: 0 });
  const size = url.getInt('size', 20, { allowed: [10, 20, 50, 100] });
  const openId = url.getInt('open', 0, { min: 1 }) || null;
  const { data, isLoading, isFetching, error, refetch } = useRefunds({ q: search.applied || undefined, status, source, from, to, page, size });
  const summary = useRefundSummary();
  const s = summary.data;
  const [rulesOpen, setRulesOpen] = useState(false);

  const columns = useMemo<ColumnDef<Refund, unknown>[]>(
    () => [
      {
        id: 'ref',
        header: 'Refund',
        enableHiding: false,
        cell: ({ row: { original: r } }) => (
          <div>
            <div className="font-mono text-[12.5px]">{r.refundReference}</div>
            <div className="text-xs text-muted-foreground">{SOURCE_LABEL[r.source]}</div>
          </div>
        ),
      },
      {
        id: 'student',
        header: 'Student',
        meta: { label: 'Student' },
        cell: ({ row: { original: r } }) => <span className="font-medium">{r.studentName ?? `Account #${r.userId}`}</span>,
      },
      {
        id: 'booking',
        header: 'Booking',
        meta: { label: 'Booking' },
        cell: ({ row: { original: r } }) => (
          <div className="min-w-0">
            <div className="font-mono text-[12.5px]">{r.bookingReference}</div>
            <div className="max-w-48 truncate text-xs text-muted-foreground">{r.studyHallName}</div>
          </div>
        ),
      },
      { id: 'paid', header: 'Paid', meta: { label: 'Paid', headerClassName: 'text-right', cellClassName: 'text-right' }, cell: ({ row }) => <span className="tabular">{formatMoney(row.original.paidAmount)}</span> },
      {
        id: 'amount',
        header: 'Refund amount',
        meta: { label: 'Refund amount', headerClassName: 'text-right', cellClassName: 'text-right' },
        cell: ({ row }) => <span className="font-medium tabular">{row.original.amount === null ? 'Not decided' : formatMoney(row.original.amount)}</span>,
      },
      { id: 'status', header: 'Status', meta: { label: 'Status' }, cell: ({ row }) => <RefundStatusBadge status={row.original.status} /> },
      { id: 'requested', header: 'Requested', meta: { label: 'Requested' }, cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground tabular">{formatDateTime(row.original.requestedAt)}</span> },
    ],
    [],
  );

  const filtered = !!(search.applied || status || source || from || to);
  const clear = () => {
    search.setValue('');
    url.set({ q: undefined, status: undefined, source: undefined, from: undefined, to: undefined });
  };

  return (
    <div>
      <PageHeader
        title="Refunds"
        description="Decide on refund requests and follow the money back to the student. Cancelling a booking does not refund it."
        actions={
          <Button variant="outline" onClick={() => setRulesOpen(true)}>
            <SlidersHorizontal /> Cancellation and refund rules
          </Button>
        }
      />
      <RefundRulesSheet open={rulesOpen} onOpenChange={setRulesOpen} />

      {s && !s.gatewayEnabled && (
        <Callout tone="warning" icon={<CircleAlert />} title="Refunds are not being sent to Razorpay" className="mb-4">
          You can approve and reject requests. Approved refunds wait as Pending until PAYMENT_REFUNDS_ENABLED is turned on for the server.
        </Callout>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(['REQUESTED', 'PROCESSING', 'FAILED', 'SUCCESSFUL'] as const).map((k) => {
          // what is approved but not sent yet belongs with what is on its way
          const parts = k === 'PROCESSING' ? [s?.byStatus.PENDING, s?.byStatus.PROCESSING] : [s?.byStatus[k]];
          const count = parts.reduce((n, p) => n + (p?.count ?? 0), 0);
          const amount = parts.reduce((n, p) => n + Number(p?.amount ?? 0), 0);
          const label = { REQUESTED: 'Waiting for a decision', PROCESSING: 'On the way', FAILED: 'Failed', SUCCESSFUL: 'Refunded' }[k];
          return summary.isLoading ? (
            <Skeleton key={k} className="h-16 rounded-xl" />
          ) : (
            <StatPill
              key={k}
              label={label}
              value={s ? `${formatNumber(count)}${k !== 'REQUESTED' && count ? ` · ${formatMoney(amount)}` : ''}` : '—'}
            />
          );
        })}
      </div>

      <DataTable
        caption="Refunds"
        columns={columns}
        data={data?.content}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => void refetch()}
        getRowId={(r) => String(r.id)}
        activeRowId={openId ? String(openId) : null}
        onRowClick={(r) => url.set({ open: r.id })}
        page={page}
        size={size}
        totalElements={data?.totalElements}
        totalPages={data?.totalPages}
        onPageChange={(p) => url.set({ page: p || undefined })}
        onSizeChange={(n) => url.set({ size: n === 20 ? undefined : n, page: undefined })}
        toolbar={
          <>
            <SearchInput value={search.value} onChange={search.setValue} placeholder="Search refund, booking or Razorpay ID…" className="sm:w-80" />
            <Segmented
              label="Refund status"
              value={status ?? 'ALL'}
              onChange={(v) => url.set({ status: v === 'ALL' ? undefined : v })}
              options={[{ value: 'ALL' as const, label: 'All' }, ...REFUND_STATUSES.map((x) => ({ value: x, label: REFUND_META[x].label }))]}
            />
            <FilterSelect label="Source" value={source} onChange={(v) => url.set({ source: v })} options={SOURCES.map((x) => ({ value: x, label: SOURCE_LABEL[x] }))} />
            <div className="flex items-center gap-2">
              <Input type="date" aria-label="Requested from" value={from ?? ''} max={to} onChange={(e) => url.set({ from: e.target.value })} className="w-[9.5rem]" />
              <span className="text-muted-foreground">–</span>
              <Input type="date" aria-label="Requested to" value={to ?? ''} min={from} onChange={(e) => url.set({ to: e.target.value })} className="w-[9.5rem]" />
            </div>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={clear}>
                <X /> Clear
              </Button>
            )}
          </>
        }
        empty={
          <EmptyState
            icon={<Undo2 className="size-6" />}
            title={filtered ? 'No refunds match these filters' : 'No refunds yet'}
            description={filtered ? undefined : 'Requests from students appear here.'}
            action={
              filtered && (
                <Button variant="outline" size="sm" onClick={clear}>
                  Clear filters
                </Button>
              )
            }
          />
        }
        renderCard={(r) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px]">{r.refundReference}</span>
              <RefundStatusBadge status={r.status} />
            </div>
            <div className="text-sm font-medium">{r.studentName ?? `Account #${r.userId}`}</div>
            <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular">
              <span>
                {r.bookingReference} · {r.studyHallName}
              </span>
              <span className="font-semibold text-foreground">{formatMoney(r.amount ?? r.paidAmount)}</span>
            </div>
          </div>
        )}
      />
      <RefundDrawer id={openId} onClose={() => url.set({ open: undefined }, { replace: true })} />
    </div>
  );
}
