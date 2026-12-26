import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Archive, Pencil, Plus, Power, TicketPercent } from 'lucide-react';
import { COUPON_STATES, COUPON_STATE_META, useArchiveCoupon, useCoupon, useCoupons, useSetCouponActive, type Coupon, type CouponState } from './api';
import { CouponForm } from './CouponForm';
import { OfferStackingCard } from './OfferStackingCard';
import { CouponStateBadge, discountText, RedemptionHistory } from './components';
import { DataTable } from '@/components/data-table/DataTable';
import { SearchInput, Segmented } from '@/components/data-table/toolbar';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { CopyButton } from '@/components/shared/CopyButton';
import { InfoGrid, PageHeader, SectionTitle, StatPill } from '@/components/shared/layout-bits';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { useUrlSearch, useUrlState } from '@/hooks';
import { formatDate, formatDateTime, formatMoney, formatNumber, pluralize } from '@/lib/format';

const hallsText = (c: Coupon) => (c.allHalls ? 'All study halls' : (c.halls ?? []).map((h) => h.name).join(', ') || '—');
const planText = (c: Coupon) => (c.applicablePlan === 'DAILY' ? 'Daily only' : c.applicablePlan === 'MONTHLY' ? 'Monthly only' : 'Daily and monthly');
const usesText = (c: Coupon) => `${formatNumber(c.redeemedCount)}${c.totalUsageLimit ? ` of ${formatNumber(c.totalUsageLimit)}` : ''}`;

function CouponDrawer({ id, onClose, onEdit, onToggle, onArchive, busy }: {
  id: number | null;
  onClose: () => void;
  onEdit: (c: Coupon) => void;
  onToggle: (c: Coupon) => void;
  onArchive: (c: Coupon) => void;
  busy: boolean;
}) {
  const { data: c, isLoading, error, refetch } = useCoupon(id);
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-1 font-mono">
            {c?.code ?? 'Coupon'} {c && <CopyButton value={c.code} label="Copy code" />}
          </SheetTitle>
          <SheetDescription asChild>
            <div>{c ? <CouponStateBadge state={c.state} /> : 'Loading coupon…'}</div>
          </SheetDescription>
        </SheetHeader>
        <SheetBody className="space-y-6">
          {isLoading ? (
            <Skeleton className="h-60 rounded-xl" />
          ) : error || !c ? (
            <ErrorState error={error} onRetry={() => void refetch()} />
          ) : (
            <>
              <div>
                <div className="text-2xl font-semibold tracking-tight">{discountText(c)}</div>
                <div className="mt-1 font-medium">{c.title}</div>
                {c.description && <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{c.description}</p>}
              </div>
              {!c.archived && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => onEdit(c)}>
                    <Pencil /> Edit
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onToggle(c)} disabled={busy}>
                    <Power /> {c.active ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button size="sm" variant="destructive-outline" onClick={() => onArchive(c)}>
                    <Archive /> Archive
                  </Button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <StatPill label="Used" value={usesText(c)} />
                <StatPill label="Remaining" value={c.remainingUses === null ? 'Unlimited' : formatNumber(c.remainingUses)} />
                <StatPill label="Students" value={formatNumber(c.uniqueUsers)} />
                <StatPill label="Discount given" value={formatMoney(c.totalDiscount)} />
              </div>
              {c.reservedCount > 0 && (
                <p className="text-xs text-muted-foreground">{pluralize(c.reservedCount, 'more use')} held by bookings waiting for payment.</p>
              )}
              <section>
                <SectionTitle>Rules</SectionTitle>
                <InfoGrid
                  items={[
                    { label: 'Starts', value: formatDateTime(c.startsAt) },
                    { label: 'Expires', value: formatDateTime(c.expiresAt) },
                    { label: 'Minimum booking amount', value: c.minBookingAmount ? formatMoney(c.minBookingAmount) : 'None' },
                    { label: 'Uses per student', value: c.perUserLimit ?? 'Unlimited' },
                    { label: 'Booking type', value: planText(c) },
                    { label: 'Study halls', value: hallsText(c) },
                    { label: 'Created', value: formatDateTime(c.createdAt) },
                    { label: 'Last changed', value: formatDateTime(c.updatedAt) },
                  ]}
                />
              </section>
              <section>
                <SectionTitle>Redemption history</SectionTitle>
                <RedemptionHistory key={c.id} filter={{ couponId: c.id }} />
              </section>
            </>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

export default function CouponsPage() {
  const url = useUrlState();
  const search = useUrlSearch('q');
  const state = url.getEnum<CouponState>('state', COUPON_STATES);
  const page = url.getInt('page', 0, { min: 0 });
  const size = url.getInt('size', 20, { allowed: [10, 20, 50, 100] });
  const openId = url.getInt('open', 0, { min: 1 }) || null;
  const { data, isLoading, isFetching, error, refetch } = useCoupons({ q: search.applied || undefined, state, page, size });
  const setActive = useSetCouponActive();
  const archive = useArchiveCoupon();
  const [form, setForm] = useState<{ coupon: Coupon | null } | null>(null);
  const [lastEdited, setLastEdited] = useState<Coupon | null>(null);
  const [confirm, setConfirm] = useState<Coupon | null>(null);

  const edit = (coupon: Coupon | null) => {
    setLastEdited(coupon);
    setForm({ coupon });
  };

  const columns = useMemo<ColumnDef<Coupon, unknown>[]>(
    () => [
      {
        id: 'code',
        header: 'Coupon',
        enableHiding: false,
        cell: ({ row: { original: c } }) => (
          <div className="min-w-0">
            <code className="font-mono text-[13px] font-semibold">{c.code}</code>
            <div className="max-w-60 truncate text-xs text-muted-foreground">{c.title}</div>
          </div>
        ),
      },
      { id: 'discount', header: 'Discount', meta: { label: 'Discount' }, cell: ({ row }) => <span className="font-medium">{discountText(row.original)}</span> },
      {
        id: 'validity',
        header: 'Valid',
        meta: { label: 'Valid' },
        cell: ({ row: { original: c } }) => (
          <span className="whitespace-nowrap tabular">
            {formatDate(c.startsAt)} → {formatDate(c.expiresAt)}
          </span>
        ),
      },
      { id: 'halls', header: 'Study halls', meta: { label: 'Study halls' }, cell: ({ row }) => <span className="block max-w-44 truncate">{hallsText(row.original)}</span> },
      { id: 'used', header: 'Used', meta: { label: 'Used', headerClassName: 'text-right', cellClassName: 'text-right' }, cell: ({ row }) => <span className="whitespace-nowrap tabular">{usesText(row.original)}</span> },
      { id: 'given', header: 'Discount given', meta: { label: 'Discount given', headerClassName: 'text-right', cellClassName: 'text-right' }, cell: ({ row }) => <span className="tabular">{formatMoney(row.original.totalDiscount)}</span> },
      { id: 'state', header: 'Status', meta: { label: 'Status' }, cell: ({ row }) => <CouponStateBadge state={row.original.state} /> },
    ],
    [],
  );

  const filtered = !!(search.applied || state);
  const create = (
    <Button onClick={() => edit(null)}>
      <Plus /> New coupon
    </Button>
  );

  return (
    <div>
      <PageHeader title="Coupons" description="Codes students apply when they book. SPACZ checks every rule and counts every use on the server." actions={create} />
      <DataTable
        caption="Coupons"
        columns={columns}
        data={data?.content}
        loading={isLoading}
        fetching={isFetching}
        error={error}
        onRetry={() => void refetch()}
        getRowId={(c) => String(c.id)}
        activeRowId={openId ? String(openId) : null}
        onRowClick={(c) => url.set({ open: c.id })}
        page={page}
        size={size}
        totalElements={data?.totalElements}
        totalPages={data?.totalPages}
        onPageChange={(p) => url.set({ page: p || undefined })}
        onSizeChange={(s) => url.set({ size: s === 20 ? undefined : s, page: undefined })}
        toolbar={
          <>
            <SearchInput value={search.value} onChange={search.setValue} placeholder="Search code or title…" />
            <Segmented
              label="Coupon status"
              value={state ?? 'ALL'}
              onChange={(v) => url.set({ state: v === 'ALL' ? undefined : v })}
              options={[{ value: 'ALL' as const, label: 'All' }, ...COUPON_STATES.map((s) => ({ value: s, label: COUPON_STATE_META[s].label }))]}
            />
          </>
        }
        empty={
          <EmptyState
            icon={<TicketPercent className="size-6" />}
            title={filtered ? 'No coupons match' : 'No coupons yet'}
            description={filtered ? undefined : 'Create a code to give students a discount.'}
            action={
              filtered ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    search.setValue('');
                    url.set({ q: undefined, state: undefined });
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                create
              )
            }
          />
        }
        renderCard={(c) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-sm font-semibold">{c.code}</code>
              <CouponStateBadge state={c.state} />
            </div>
            <div className="text-sm">{discountText(c)}</div>
            <div className="flex justify-between gap-2 text-xs text-muted-foreground tabular">
              <span>
                {formatDate(c.startsAt)} → {formatDate(c.expiresAt)}
              </span>
              <span>Used {usesText(c)}</span>
            </div>
          </div>
        )}
      />

      <OfferStackingCard />

      <CouponDrawer
        id={openId}
        onClose={() => url.set({ open: undefined }, { replace: true })}
        onEdit={edit}
        onToggle={(c) => setActive.mutate({ coupon: c, active: !c.active })}
        onArchive={setConfirm}
        busy={setActive.isPending}
      />
      <CouponForm coupon={form ? form.coupon : lastEdited} open={!!form} onOpenChange={(o) => !o && setForm(null)} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Archive ${confirm?.code}?`}
        description="Students can no longer use it and it can’t be reactivated. Bookings that used it, and its redemption history, are kept."
        confirmLabel="Archive"
        destructive
        pending={archive.isPending}
        onConfirm={() => confirm && archive.mutate(confirm, { onSettled: () => setConfirm(null) })}
      />
    </div>
  );
}
