import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDownLeft, ArrowUpRight, Banknote, Download, FileSpreadsheet, Landmark, Receipt, RotateCcw, Wallet, X, Info } from 'lucide-react';
import { toast } from 'sonner';
import {
  TRANSACTION_SORTABLE,
  fetchAllTransactions,
  usePaymentAudit,
  useTransactionSummary,
  useTransactions,
  type TransactionFilters,
} from '@/features/payments/api';
import { REFUNDS_ENABLED, REFUNDS_UNAVAILABLE_MESSAGE, REFUNDS_UNAVAILABLE_TITLE } from '@/lib/features';
import { Callout } from '@/components/shared/states';
import { StudentName, summaryName, useUserNames } from '@/features/users/names';
import { DataTable, parseSort, serializeSort } from '@/components/data-table/DataTable';
import { FilterSelect, Segmented } from '@/components/data-table/toolbar';
import { PageHeader, InfoGrid, SectionTitle } from '@/components/shared/layout-bits';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { CopyButton } from '@/components/shared/CopyButton';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { useUrlState, type UrlPatch } from '@/hooks';
import { datePreset, formatDateTime, formatMoney, formatNumber, humanize } from '@/lib/format';
import { downloadFile, timestampForFile, toCsv } from '@/lib/utils';
import { errorMessage } from '@/lib/api/errors';
import { PAYMENT_METHODS, type PaymentMethod, type Transaction, type TransactionStatus, type TransactionType } from '@/lib/api/types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
type Preset = 'today' | 'week' | 'month';
const METHOD_LABEL: Record<PaymentMethod, string> = { ONLINE: 'Online (Razorpay)', PAY_AT_HALL: 'Pay at Hall' };

function MoneyTile({ icon, label, value, hint, tone = 'neutral', loading }: { icon: ReactNode; label: string; value: number | undefined; hint?: ReactNode; tone?: 'neutral' | 'success' | 'danger' | 'warning'; loading?: boolean }) {
  const toneCls = { neutral: 'bg-primary-soft text-primary', success: 'bg-success/12 text-success', danger: 'bg-destructive/10 text-destructive', warning: 'bg-warning/15 text-amber-700 dark:text-amber-300' }[tone];
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <span className={`flex size-9 items-center justify-center rounded-xl [&_svg]:size-4 ${toneCls}`}>{icon}</span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
      {loading ? <Skeleton className="mt-3 h-8 w-32" /> : <div className="mt-3 text-2xl font-semibold tracking-tight tabular">{formatMoney(value ?? 0)}</div>}
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

function PaymentAuditList({ paymentId }: { paymentId: number }) {
  const { data, isLoading, error, refetch } = usePaymentAudit(paymentId);
  if (isLoading) return <Skeleton className="h-24 rounded-xl" />;
  if (error) return <ErrorState compact error={error} onRetry={() => void refetch()} />;
  if (!data?.length) return <p className="text-sm text-muted-foreground">No audit events recorded.</p>;
  return (
    <ol className="space-y-2">
      {data.map((ev) => (
        <li key={ev.id} className="rounded-lg border px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{humanize(ev.action)}</span>
            <span className="text-xs text-muted-foreground tabular">{formatDateTime(ev.createdAt)}</span>
          </div>
          <div className="text-xs text-muted-foreground">
            {ev.previousStatus || ev.newStatus ? `${ev.previousStatus ?? '—'} → ${ev.newStatus ?? '—'}` : null}
            {ev.actorType && ` · by ${humanize(ev.actorType)}${ev.actorId ? ` #${ev.actorId}` : ''}`}
          </div>
          {ev.metadata && <div className="mt-1 font-mono text-[11px] break-all text-muted-foreground">{ev.metadata}</div>}
        </li>
      ))}
    </ol>
  );
}

function TransactionDrawer({ tx, studentLabel, onClose }: { tx: Transaction | undefined; studentLabel: ReactNode; onClose: () => void }) {
  return (
    <Sheet open={!!tx} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            {tx?.type === 'REFUND' ? 'Refund' : 'Payment'}
            {tx && (
              <span className="inline-flex items-center gap-1 font-mono text-base font-medium text-muted-foreground">
                {tx.transactionReference} <CopyButton value={tx.transactionReference} label="Copy reference" />
              </span>
            )}
          </SheetTitle>
          <SheetDescription>{tx ? <StatusBadge status={tx.status} /> : null}</SheetDescription>
        </SheetHeader>
        {tx && (
          <SheetBody className="space-y-6">
            <div className="rounded-2xl border bg-gradient-to-br from-primary/6 to-transparent p-5">
              <div className="text-xs text-muted-foreground">{tx.type === 'REFUND' ? 'Refunded to the student' : 'Received'}</div>
              <div className="text-3xl font-semibold tracking-tight tabular">{formatMoney(tx.amount)}</div>
              <div className="mt-1 text-[13px] text-muted-foreground">{tx.description}</div>
            </div>
            <section>
              <SectionTitle>Details</SectionTitle>
              <InfoGrid
                items={[
                  { label: 'Student', value: studentLabel },
                  {
                    label: 'Booking',
                    value: tx.bookingId ? (
                      <Link to={`/bookings?open=${tx.bookingId}`} className="font-mono hover:text-primary hover:underline">
                        {tx.bookingReference ?? `#${tx.bookingId}`}
                      </Link>
                    ) : (
                      '—'
                    ),
                  },
                  { label: 'Study hall', value: tx.studyHallId ? <Link to={`/studyhalls/${tx.studyHallId}`} className="hover:text-primary hover:underline">#{tx.studyHallId}</Link> : '—' },
                  { label: 'Vendor', value: tx.vendorId ? <Link to={`/vendors/${tx.vendorId}`} className="hover:text-primary hover:underline">#{tx.vendorId}</Link> : '—' },
                  { label: 'Method', value: tx.paymentMethod ? METHOD_LABEL[tx.paymentMethod] : '—' },
                  { label: 'Collected by vendor', value: tx.collectedByVendorId ? `#${tx.collectedByVendorId}` : '—' },
                  { label: 'Occurred', value: formatDateTime(tx.occurredAt) },
                  { label: 'Completed', value: tx.completedAt ? formatDateTime(tx.completedAt) : 'Not yet' },
                  { label: 'Gateway', value: tx.gatewayProvider ? humanize(tx.gatewayProvider) : '—' },
                  { label: 'Gateway order', value: tx.gatewayOrderId ?? '—', mono: true, copy: tx.gatewayOrderId },
                  { label: 'Gateway payment', value: tx.gatewayPaymentId ?? '—', mono: true, copy: tx.gatewayPaymentId },
                  { label: 'Gateway refund', value: tx.gatewayRefundId ?? '—', mono: true, copy: tx.gatewayRefundId },
                  { label: 'Payment ID', value: tx.paymentId ? `#${tx.paymentId}` : '—', mono: true },
                ]}
              />
            </section>
            {tx.paymentId && (
              <section>
                <SectionTitle>Payment audit trail</SectionTitle>
                <PaymentAuditList paymentId={tx.paymentId} />
              </section>
            )}
          </SheetBody>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default function TransactionsPage() {
  const url = useUrlState();
  const setUrl = (patch: UrlPatch, opts?: { replace?: boolean }) => url.set(patch, opts);
  const page = url.getInt('page', 0, { min: 0 });
  const size = url.getInt('size', 20, { allowed: [10, 20, 50, 100] });
  const type = url.getEnum<TransactionType>('type', ['PAYMENT', 'REFUND']);
  const status = url.getEnum<TransactionStatus>('status', ['PENDING', 'SUCCESS']);
  const method = url.getEnum<PaymentMethod>('method', PAYMENT_METHODS);
  const preset = url.getEnum<Preset>('preset', ['today', 'week', 'month'], undefined);
  const presetRange = preset ? datePreset(preset) : undefined;
  const fromRaw = url.get('from');
  const toRaw = url.get('to');
  const from = presetRange?.from ?? (ISO_DATE.test(fromRaw) ? fromRaw : undefined);
  const to = presetRange?.to ?? (ISO_DATE.test(toRaw) ? toRaw : undefined);
  const vendorId = url.getInt('vendorId', 0, { min: 1 }) || undefined;
  const userId = url.getInt('userId', 0, { min: 1 }) || undefined;
  const studyHallId = url.getInt('studyHallId', 0, { min: 1 }) || undefined;
  const sort = parseSort(url.get('sort'), TRANSACTION_SORTABLE);
  const openId = url.getInt('open', 0, { min: 1 }) || null;

  const filters: TransactionFilters = { type, status, paymentMethod: method, from, to, vendorId, userId, studyHallId };
  const { data, isLoading, isFetching, error, refetch } = useTransactions({ ...filters, page, size, sort: serializeSort(sort) });
  const summary = useTransactionSummary(filters);
  const rows = data?.content;
  const { names } = useUserNames((rows ?? []).map((r) => r.userId));
  const openRow = rows?.find((r) => r.id === openId);
  const [exporting, setExporting] = useState(false);

  const columns = useMemo<ColumnDef<Transaction, unknown>[]>(
    () => [
      {
        id: 'ref',
        header: 'Reference',
        enableHiding: false,
        cell: ({ row }) => (
          <span className="group/ref inline-flex items-center gap-0.5 font-mono text-[12.5px]">
            {row.original.transactionReference}
            <CopyButton value={row.original.transactionReference} label="Copy reference" className="opacity-0 group-hover/ref:opacity-100" />
          </span>
        ),
      },
      {
        id: 'type',
        header: 'Type',
        meta: { label: 'Type' },
        cell: ({ row }) =>
          row.original.type === 'REFUND' ? (
            <Badge tone="violet">
              <ArrowUpRight className="size-3" aria-hidden /> Refund
            </Badge>
          ) : (
            <Badge tone="success">
              <ArrowDownLeft className="size-3" aria-hidden /> Payment
            </Badge>
          ),
      },
      {
        id: 'student',
        header: 'Student',
        meta: { label: 'Student' },
        cell: ({ row }) => <StudentName userId={row.original.userId} summary={names.get(row.original.userId ?? -1)} />,
      },
      {
        id: 'booking',
        header: 'Booking',
        meta: { label: 'Booking' },
        cell: ({ row }) =>
          row.original.bookingId ? (
            <Link to={`/bookings?open=${row.original.bookingId}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[12.5px] hover:text-primary hover:underline">
              {row.original.bookingReference ?? `#${row.original.bookingId}`}
            </Link>
          ) : (
            '—'
          ),
      },
      {
        id: 'method',
        header: 'Method',
        meta: { label: 'Method' },
        cell: ({ row }) => (row.original.paymentMethod ? <Badge tone={row.original.paymentMethod === 'ONLINE' ? 'info' : 'orange'}>{METHOD_LABEL[row.original.paymentMethod]}</Badge> : '—'),
      },
      {
        id: 'amount',
        header: 'Amount',
        meta: { label: 'Amount', sortField: 'amount', headerClassName: 'text-right', cellClassName: 'text-right' },
        cell: ({ row }) => (
          <span className={`font-medium tabular ${row.original.type === 'REFUND' ? 'text-violet-700 dark:text-violet-300' : ''}`}>
            {row.original.type === 'REFUND' ? '−' : ''}
            {formatMoney(row.original.amount)}
          </span>
        ),
      },
      { id: 'status', header: 'Status', meta: { label: 'Status' }, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: 'occurredAt',
        header: 'When',
        meta: { label: 'When', sortField: 'occurredAt' },
        cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground tabular">{formatDateTime(row.original.occurredAt)}</span>,
      },
      {
        id: 'gateway',
        header: 'Gateway payment',
        meta: { label: 'Gateway payment', hidden: true },
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.gatewayPaymentId ?? '—'}</span>,
      },
    ],
    [names],
  );

  const s = summary.data;
  const anyFilter = !!(type || status || method || from || to || vendorId || userId || studyHallId);
  const clearFilters = () =>
    setUrl({ type: undefined, status: undefined, method: undefined, preset: undefined, from: undefined, to: undefined, vendorId: undefined, userId: undefined, studyHallId: undefined });

  /** Full report for the active filters: every row (all pages) plus the summary, as CSV. */
  const downloadReport = async () => {
    setExporting(true);
    try {
      const all = await fetchAllTransactions(filters);
      const csv = toCsv(all.rows, [
        { header: 'Reference', value: (r) => r.transactionReference },
        { header: 'Type', value: (r) => r.type },
        { header: 'Status', value: (r) => r.status },
        { header: 'Amount (INR)', value: (r) => (r.type === 'REFUND' ? -Number(r.amount) : Number(r.amount)) },
        { header: 'Method', value: (r) => r.paymentMethod },
        { header: 'Occurred (IST)', value: (r) => formatDateTime(r.occurredAt) },
        { header: 'Completed (IST)', value: (r) => (r.completedAt ? formatDateTime(r.completedAt) : '') },
        { header: 'Booking', value: (r) => r.bookingReference },
        { header: 'Student ID', value: (r) => r.userId },
        { header: 'Vendor ID', value: (r) => r.vendorId },
        { header: 'Study hall ID', value: (r) => r.studyHallId },
        { header: 'Gateway order', value: (r) => r.gatewayOrderId },
        { header: 'Gateway payment', value: (r) => r.gatewayPaymentId },
        { header: 'Gateway refund', value: (r) => r.gatewayRefundId },
        { header: 'Description', value: (r) => r.description },
      ]);
      const range = `${from ?? 'start'}_to_${to ?? 'today'}`;
      const totals = s
        ? [
            '',
            `Summary (${from ?? 'all time'} to ${to ?? 'today'})`,
            `Payments,${s.paymentCount},Collected (INR),${s.collected}`,
            `Refunds,${s.refundCount},Refunded (INR),${s.refunded}`,
            `,,Refund pending (INR),${s.refundPending}`,
            `,,Net (INR),${s.net}`,
            ...PAYMENT_METHODS.map((m) => `,,Collected via ${METHOD_LABEL[m]} (INR),${s.collectedByMethod?.[m] ?? 0}`),
          ].join('\n')
        : '';
      downloadFile(`spacz-transactions-${range}-${timestampForFile()}.csv`, csv + '\n' + totals);
      toast.success(`Report downloaded: ${formatNumber(all.rows.length)} transactions`, {
        description: all.truncated ? `Capped at ${formatNumber(all.rows.length)} of ${formatNumber(all.total)} rows; narrow the date range for the rest.` : 'All pages with the active filters, plus totals.',
      });
    } catch (e) {
      toast.error('Could not build the report', { description: errorMessage(e) });
    } finally {
      setExporting(false);
    }
  };

  const idFilter = (key: 'vendorId' | 'userId' | 'studyHallId', label: string, value: number | undefined) => (
    <Input
      type="number"
      inputMode="numeric"
      min={1}
      placeholder={label}
      aria-label={`Filter by ${label}`}
      defaultValue={value ?? ''}
      key={`${key}-${value ?? ''}`}
      onBlur={(e) => setUrl({ [key]: e.target.value || undefined })}
      onKeyDown={(e) => e.key === 'Enter' && setUrl({ [key]: (e.target as HTMLInputElement).value || undefined })}
      className="w-28"
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transactions"
        description="Every rupee received and refunded on SPACZ: Razorpay payments, Pay at Hall collections and refunds. Failed or abandoned payments moved no money and are not listed here."
        actions={
          <Button variant="outline" onClick={() => void downloadReport()} loading={exporting}>
            {!exporting && <FileSpreadsheet />} Download report
          </Button>
        }
      />

      {summary.error ? (
        <Card>
          <ErrorState compact error={summary.error} onRetry={() => void summary.refetch()} title="Totals unavailable" />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MoneyTile icon={<Banknote />} label="Collected" tone="success" value={s?.collected} loading={summary.isLoading} hint={s && `${formatNumber(s.paymentCount)} payments`} />
          <MoneyTile icon={<RotateCcw />} label="Refunded" tone="danger" value={s?.refunded} loading={summary.isLoading} hint={s && `${formatNumber(s.refundCount)} refunds`} />
          <MoneyTile icon={<Receipt />} label="Refunds pending" tone="warning" value={s?.refundPending} loading={summary.isLoading} hint="Being processed by Razorpay" />
          <MoneyTile
            icon={<Wallet />}
            label="Net revenue"
            value={s?.net}
            loading={summary.isLoading}
            hint={
              s && (
                <span className="inline-flex flex-wrap gap-x-3">
                  <span className="inline-flex items-center gap-1">
                    <Landmark className="size-3" aria-hidden /> Online {formatMoney(s.collectedByMethod?.ONLINE ?? 0)}
                  </span>
                  <span>At hall {formatMoney(s.collectedByMethod?.PAY_AT_HALL ?? 0)}</span>
                </span>
              )
            }
          />
        </div>
      )}

      {type === 'REFUND' && !REFUNDS_ENABLED && (
        <Callout tone="warning" icon={<Info className="text-warning" />} title={REFUNDS_UNAVAILABLE_TITLE} className="mb-4">
          {REFUNDS_UNAVAILABLE_MESSAGE}
        </Callout>
      )}
      <DataTable
        caption="Transactions"
        columns={columns}
        data={rows}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => void refetch()}
        getRowId={(r) => String(r.id)}
        activeRowId={openId ? String(openId) : null}
        onRowClick={(r) => setUrl({ open: r.id })}
        sort={sort}
        onSortChange={(v) => setUrl({ sort: serializeSort(v) })}
        page={page}
        size={size}
        totalElements={data?.totalElements}
        totalPages={data?.totalPages}
        onPageChange={(p) => setUrl({ page: p || undefined })}
        onSizeChange={(v) => setUrl({ size: v === 20 ? undefined : v, page: undefined })}
        toolbar={
          <>
            <Segmented
              label="Type"
              value={type ?? 'ALL'}
              onChange={(v) => setUrl({ type: v === 'ALL' ? undefined : v })}
              options={[
                { value: 'ALL', label: 'All' },
                { value: 'PAYMENT', label: 'Payments' },
                { value: 'REFUND', label: 'Refunds' },
              ]}
            />
            <FilterSelect<TransactionStatus>
              label="Status"
              value={status}
              onChange={(v) => setUrl({ status: v || undefined })}
              options={[
                { value: 'SUCCESS', label: 'Success' },
                { value: 'PENDING', label: 'Pending' },
              ]}
            />
            <FilterSelect<PaymentMethod>
              label="Method"
              value={method}
              onChange={(v) => setUrl({ method: v || undefined })}
              options={PAYMENT_METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m] }))}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                label="Date preset"
                value={preset ?? 'custom'}
                onChange={(v) => setUrl({ preset: v === 'custom' ? undefined : v, from: undefined, to: undefined })}
                options={[
                  { value: 'custom', label: 'Any date' },
                  { value: 'today', label: 'Today' },
                  { value: 'week', label: 'This week' },
                  { value: 'month', label: 'This month' },
                ]}
              />
              <Input type="date" aria-label="From date" value={from ?? ''} onChange={(e) => setUrl({ from: e.target.value, preset: undefined, ...(presetRange ? { to: presetRange.to } : {}) })} className="w-[9.5rem]" />
              <span className="text-muted-foreground">–</span>
              <Input type="date" aria-label="To date" value={to ?? ''} min={from} onChange={(e) => setUrl({ to: e.target.value, preset: undefined, ...(presetRange ? { from: presetRange.from } : {}) })} className="w-[9.5rem]" />
            </div>
            {idFilter('vendorId', 'Vendor ID', vendorId)}
            {idFilter('studyHallId', 'Hall ID', studyHallId)}
            {idFilter('userId', 'Student ID', userId)}
            {anyFilter && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X /> Clear
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={!rows?.length}
              onClick={() => {
                downloadFile(
                  `spacz-transactions-page${page + 1}-${timestampForFile()}.csv`,
                  toCsv(rows ?? [], [
                    { header: 'Reference', value: (r) => r.transactionReference },
                    { header: 'Type', value: (r) => r.type },
                    { header: 'Status', value: (r) => r.status },
                    { header: 'Amount (INR)', value: (r) => r.amount },
                    { header: 'Method', value: (r) => r.paymentMethod },
                    { header: 'Student', value: (r) => summaryName(names.get(r.userId ?? -1)) ?? r.userId },
                    { header: 'Booking', value: (r) => r.bookingReference },
                    { header: 'When (IST)', value: (r) => formatDateTime(r.occurredAt) },
                  ]),
                );
              }}
            >
              <Download /> Export page
            </Button>
          </>
        }
        empty={
          <EmptyState
            icon={<Receipt className="size-6" />}
            title={anyFilter ? 'No transactions match these filters' : 'No money has moved yet'}
            description={anyFilter ? undefined : 'Transactions appear when a student pays online or a vendor confirms a Pay at Hall payment.'}
            action={
              anyFilter && (
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              )
            }
          />
        }
        renderCard={(t) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px]">{t.transactionReference}</span>
              <StatusBadge status={t.status} />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground tabular">
              <span>
                {humanize(t.type)} · {formatDateTime(t.occurredAt)}
              </span>
              <span className="font-semibold text-foreground">{formatMoney(t.amount)}</span>
            </div>
          </div>
        )}
      />
      <TransactionDrawer
        tx={openRow}
        studentLabel={<StudentName userId={openRow?.userId} summary={names.get(openRow?.userId ?? -1)} showContact />}
        onClose={() => setUrl({ open: undefined }, { replace: true })}
      />
    </div>
  );
}
