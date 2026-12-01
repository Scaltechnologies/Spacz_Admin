import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Banknote, CheckCircle2, HandCoins, Landmark, Loader, Smartphone, XCircle } from 'lucide-react';
import { WITHDRAWAL_SORTABLE, useWithdrawal, useWithdrawalAction, useWithdrawals, type WithdrawalAction } from './api';
import { DataTable, parseSort, serializeSort } from '@/components/data-table/DataTable';
import { Segmented } from '@/components/data-table/toolbar';
import { InfoGrid, PageHeader, SectionTitle, Timeline, type TimelineEntry } from '@/components/shared/layout-bits';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { CopyButton } from '@/components/shared/CopyButton';
import { Callout, EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label, Skeleton } from '@/components/ui/primitives';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { useUrlState } from '@/hooks';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { isApiError } from '@/lib/api/errors';
import { WITHDRAWAL_STATUSES, type AdminWithdrawal, type WithdrawalStatus } from '@/lib/api/types';
import { statusMeta } from '@/lib/status';

type Kind = WithdrawalAction['kind'];

const ACTION_COPY: Record<Kind, { title: string; button: string; field?: string; required?: boolean; hint: string; variant: 'default' | 'success' | 'destructive' }> = {
  processing: {
    title: 'Start processing this withdrawal?',
    button: 'Start processing',
    field: 'Note (optional)',
    hint: 'Tells the partner you are sending the money. They can no longer cancel the request.',
    variant: 'default',
  },
  paid: {
    title: 'Mark as paid',
    button: 'Mark as paid',
    field: 'UTR / UPI transaction ID',
    required: true,
    hint: 'Only after the transfer has gone through. The reference is shown to the partner.',
    variant: 'success',
  },
  reject: {
    title: 'Reject this withdrawal?',
    button: 'Reject',
    field: 'Reason',
    required: true,
    hint: 'Shown to the partner. The amount goes back to their available balance.',
    variant: 'destructive',
  },
};

function ActionDialog({ w, kind, onClose }: { w: AdminWithdrawal; kind: Kind | null; onClose: () => void }) {
  const act = useWithdrawalAction();
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!kind) return null;
  const copy = ACTION_COPY[kind];
  const submit = () => {
    const v = value.trim();
    if (copy.required && !v) return setError(`${copy.field} is required.`);
    if (kind === 'paid' && v.length > 100) return setError('At most 100 characters.');
    if (v.length > 500) return setError('At most 500 characters.');
    const action: WithdrawalAction =
      kind === 'processing' ? { kind, note: v || undefined } : kind === 'paid' ? { kind, payoutReference: v, note: note.trim() || undefined } : { kind, reason: v };
    act.mutate(
      { id: w.id, action },
      {
        onSuccess: () => {
          setValue('');
          setNote('');
          onClose();
        },
        onError: (e) => isApiError(e) && setError(e.message),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !act.isPending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>
            {w.reference} · {formatMoney(w.amount)} to {w.vendorBusinessName ?? `vendor #${w.vendorId}`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="w-value">
            {copy.field} {copy.required && <span className="text-destructive">*</span>}
          </Label>
          {kind === 'paid' ? (
            <Input id="w-value" className="font-mono" value={value} maxLength={100} onChange={(e) => (setValue(e.target.value), setError(null))} aria-invalid={!!error} placeholder="UTR 412345678901" />
          ) : (
            <Textarea id="w-value" rows={3} value={value} maxLength={500} onChange={(e) => (setValue(e.target.value), setError(null))} aria-invalid={!!error} />
          )}
          <p className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{error ?? copy.hint}</p>
          {kind === 'paid' && (
            <>
              <Label htmlFor="w-note" className="mt-2">
                Note (optional)
              </Label>
              <Textarea id="w-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={act.isPending}>
            Cancel
          </Button>
          <Button variant={copy.variant} onClick={submit} loading={act.isPending}>
            {copy.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function timeline(w: AdminWithdrawal): TimelineEntry[] {
  const t: TimelineEntry[] = [{ id: 'req', tone: 'warning', icon: <HandCoins />, title: 'Requested by the partner', description: w.vendorNote ?? undefined, time: w.requestedAt }];
  if (w.processingAt) t.push({ id: 'proc', tone: 'info', icon: <Loader />, title: 'Processing started', description: w.adminNote ?? undefined, time: w.processingAt });
  if (w.paidAt) t.push({ id: 'paid', tone: 'success', icon: <CheckCircle2 />, title: 'Paid', description: w.payoutReference ? `Reference ${w.payoutReference}` : undefined, time: w.paidAt });
  if (w.rejectedAt) t.push({ id: 'rej', tone: 'danger', icon: <XCircle />, title: 'Rejected', description: w.rejectionReason ?? undefined, time: w.rejectedAt });
  if (w.cancelledAt) t.push({ id: 'can', tone: 'neutral', icon: <XCircle />, title: 'Cancelled by the partner', time: w.cancelledAt });
  return t;
}

function WithdrawalDrawer({ id, initial, onClose }: { id: number | null; initial?: AdminWithdrawal; onClose: () => void }) {
  const { data: w, isLoading, error, refetch } = useWithdrawal(id, initial);
  const [kind, setKind] = useState<Kind | null>(null);
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            Withdrawal
            {w && (
              <span className="inline-flex items-center gap-1 font-mono text-base font-medium text-muted-foreground">
                {w.reference} <CopyButton value={w.reference} label="Copy reference" />
              </span>
            )}
          </SheetTitle>
          <SheetDescription>{w ? <StatusBadge status={w.status} /> : 'Loading…'}</SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          {isLoading ? (
            <Skeleton className="h-48 rounded-xl" />
          ) : error || !w ? (
            <ErrorState error={error} onRetry={() => void refetch()} />
          ) : (
            <>
              <div className="rounded-2xl border bg-gradient-to-br from-primary/6 to-transparent p-5">
                <div className="text-xs text-muted-foreground">Amount to send</div>
                <div className="text-3xl font-semibold tracking-tight tabular">{formatMoney(w.amount)}</div>
                <Link to={`/vendors/${w.vendorId}?tab=wallet`} className="mt-1 inline-block text-[13px] text-muted-foreground hover:text-primary hover:underline">
                  {w.vendorBusinessName ?? `Vendor #${w.vendorId}`} {w.vendorPhone && `· ${w.vendorPhone}`}
                </Link>
              </div>
              <section>
                <SectionTitle>Pay to</SectionTitle>
                {w.payoutMethod === 'UPI' ? (
                  <InfoGrid items={[{ label: 'Method', value: 'UPI' }, { label: 'UPI ID', value: w.upiId, mono: true, copy: w.upiId }]} />
                ) : (
                  <InfoGrid
                    items={[
                      { label: 'Method', value: 'Bank transfer' },
                      { label: 'Account holder', value: w.accountHolderName, copy: w.accountHolderName },
                      { label: 'Account number', value: w.accountNumber, mono: true, copy: w.accountNumber },
                      { label: 'IFSC', value: w.ifscCode, mono: true, copy: w.ifscCode },
                      { label: 'Bank', value: w.bankName },
                    ]}
                  />
                )}
              </section>
              {w.rejectionReason && (
                <Callout tone="danger" title="Rejection reason">
                  {w.rejectionReason}
                </Callout>
              )}
              <section>
                <SectionTitle>Timeline</SectionTitle>
                <Timeline items={timeline(w)} />
              </section>
              <ActionDialog w={w} kind={kind} onClose={() => setKind(null)} />
            </>
          )}
        </SheetBody>
        {w && (w.status === 'PENDING' || w.status === 'PROCESSING') && (
          <SheetFooter>
            <Button variant="outline" onClick={() => setKind('reject')}>
              <XCircle /> Reject
            </Button>
            {w.status === 'PENDING' && (
              <Button variant="outline" onClick={() => setKind('processing')}>
                <Loader /> Start processing
              </Button>
            )}
            <Button variant="success" onClick={() => setKind('paid')}>
              <CheckCircle2 /> Mark paid
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}

export default function WithdrawalsPage() {
  const url = useUrlState();
  const page = url.getInt('page', 0, { min: 0 });
  const size = url.getInt('size', 20, { allowed: [10, 20, 50, 100] });
  const status = url.getEnum<WithdrawalStatus>('status', WITHDRAWAL_STATUSES);
  const vendorId = url.getInt('vendorId', 0, { min: 1 }) || undefined;
  const sort = parseSort(url.get('sort'), WITHDRAWAL_SORTABLE);
  const openId = url.getInt('open', 0, { min: 1 }) || null;
  const { data, isLoading, isFetching, error, refetch } = useWithdrawals({ status, vendorId, page, size, sort: serializeSort(sort) });
  const rows = data?.content;
  const openRow = rows?.find((r) => r.id === openId);
  const pendingTotal = useMemo(() => (rows ?? []).filter((r) => r.status === 'PENDING' || r.status === 'PROCESSING').reduce((a, r) => a + Number(r.amount), 0), [rows]);

  const columns = useMemo<ColumnDef<AdminWithdrawal, unknown>[]>(
    () => [
      { id: 'ref', header: 'Reference', enableHiding: false, cell: ({ row }) => <span className="font-mono text-[12.5px]">{row.original.reference}</span> },
      {
        id: 'vendor',
        header: 'Partner',
        meta: { label: 'Partner' },
        cell: ({ row }) => (
          <Link to={`/vendors/${row.original.vendorId}`} onClick={(e) => e.stopPropagation()} className="block max-w-56 truncate font-medium hover:text-primary hover:underline">
            {row.original.vendorBusinessName ?? `Vendor #${row.original.vendorId}`}
          </Link>
        ),
      },
      {
        id: 'payout',
        header: 'Pay to',
        meta: { label: 'Pay to' },
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            {row.original.payoutMethod === 'UPI' ? <Smartphone className="size-3.5" aria-hidden /> : <Landmark className="size-3.5" aria-hidden />}
            <span className="max-w-48 truncate font-mono text-xs">
              {row.original.payoutMethod === 'UPI' ? row.original.upiId : `${row.original.bankName ?? 'Bank'} ••${(row.original.accountNumber ?? '').slice(-4)}`}
            </span>
          </span>
        ),
      },
      {
        id: 'amount',
        header: 'Amount',
        meta: { label: 'Amount', sortField: 'amount', headerClassName: 'text-right', cellClassName: 'text-right' },
        cell: ({ row }) => <span className="font-medium tabular">{formatMoney(row.original.amount)}</span>,
      },
      { id: 'status', header: 'Status', meta: { label: 'Status' }, cell: ({ row }) => <StatusBadge status={row.original.status} /> },
      {
        id: 'requestedAt',
        header: 'Requested',
        meta: { label: 'Requested', sortField: 'requestedAt' },
        cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground tabular">{formatDateTime(row.original.requestedAt)}</span>,
      },
      {
        id: 'payoutRef',
        header: 'UTR',
        meta: { label: 'UTR' },
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.payoutReference ?? '—'}</span>,
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Withdrawals"
        description="Partners request payouts of their online earnings. Send the money from the bank, then mark the request paid with the UTR."
      />
      <DataTable
        caption="Withdrawals"
        columns={columns}
        data={rows}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => void refetch()}
        getRowId={(r) => String(r.id)}
        activeRowId={openId ? String(openId) : null}
        onRowClick={(r) => url.set({ open: r.id })}
        sort={sort}
        onSortChange={(v) => url.set({ sort: serializeSort(v) })}
        page={page}
        size={size}
        totalElements={data?.totalElements}
        totalPages={data?.totalPages}
        onPageChange={(p) => url.set({ page: p || undefined })}
        onSizeChange={(v) => url.set({ size: v === 20 ? undefined : v, page: undefined })}
        toolbar={
          <Segmented
            label="Status"
            value={status ?? 'ALL'}
            onChange={(v) => url.set({ status: v === 'ALL' ? undefined : v })}
            options={[{ value: 'ALL', label: 'All' }, ...WITHDRAWAL_STATUSES.map((s) => ({ value: s, label: statusMeta(s).label }))]}
          />
        }
        footer={
          pendingTotal > 0 && (
            <div className="flex items-center gap-2 border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
              <Banknote className="size-3.5" aria-hidden /> Open requests on this page:
              <span className="font-semibold text-foreground tabular">{formatMoney(pendingTotal)}</span>
              <Badge tone="warning" className="ml-auto">
                {formatNumber((rows ?? []).filter((r) => r.status === 'PENDING').length)} waiting
              </Badge>
            </div>
          )
        }
        empty={<EmptyState icon={<HandCoins className="size-6" />} title={status ? `No ${statusMeta(status).label.toLowerCase()} withdrawals` : 'No withdrawal requests yet'} />}
        renderCard={(w) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[13px]">{w.reference}</span>
              <StatusBadge status={w.status} />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span className="truncate">{w.vendorBusinessName}</span>
              <span className="font-semibold text-foreground tabular">{formatMoney(w.amount)}</span>
            </div>
          </div>
        )}
      />
      <WithdrawalDrawer id={openId} initial={openRow} onClose={() => url.set({ open: undefined }, { replace: true })} />
    </div>
  );
}
