import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Archive, BadgePercent, Pencil, Plus, Power, PowerOff } from 'lucide-react';
import { useArchiveOffer, useOffers, useSaveOffer, useSetOfferActive } from './api';
import { TargetPicker } from '@/components/shared/TargetPicker';
import { ImageUploadField } from '@/components/shared/ImageUploadField';
import { PageHeader } from '@/components/shared/layout-bits';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, NativeSelect, Skeleton, Switch } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { formatDateTime, formatMoney, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Offer, OfferInput, OfferTargetType } from '@/lib/api/types';

const TARGET_LABEL: Record<OfferTargetType, string> = {
  ALL_USERS: 'All students',
  STUDY_HALLS: 'Selected study halls',
  USERS: 'Specific students',
  VENDORS: 'Selected vendors’ halls',
};

/** <input type="datetime-local"> works in local time; the API wants ISO instants. */
function toLocalInput(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string) => new Date(v).toISOString();
const optionalMoney = z.union([z.literal(''), z.coerce.number().positive('Must be more than 0').max(99_999_999)]);

/** Mirrors OfferRequest bean validation. */
const offerSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(120, 'At most 120 characters'),
    description: z.string().max(1000, 'At most 1000 characters'),
    imageUrl: z.union([z.literal(''), z.string().trim().url('Enter a full https:// URL').max(500)]),
    discountType: z.enum(['PERCENTAGE', 'FLAT']),
    discountValue: z.coerce.number({ invalid_type_error: 'Enter a number' }).min(0.01, 'Must be more than 0').max(99_999_999),
    maxDiscount: optionalMoney,
    minBookingAmount: z.union([z.literal(''), z.coerce.number().min(0, 'Cannot be negative').max(9_999_999_999)]),
    applicablePlan: z.enum(['ANY', 'DAILY', 'MONTHLY']),
    firstBookingOnly: z.boolean(),
    terms: z.string().max(1000, 'At most 1000 characters'),
    startAt: z.string().min(1, 'Start is required'),
    endAt: z.string().min(1, 'End is required'),
    active: z.boolean(),
    priority: z.coerce.number().int('Whole number').min(-1000).max(1000),
    targetType: z.enum(['ALL_USERS', 'STUDY_HALLS', 'USERS', 'VENDORS']),
    targetIds: z.array(z.number().int().positive()).max(500, 'At most 500 targets'),
  })
  .refine((v) => v.targetType === 'ALL_USERS' || v.targetIds.length > 0, { path: ['targetIds'], message: 'Pick at least one' })
  .refine((v) => !v.startAt || !v.endAt || new Date(v.endAt) > new Date(v.startAt), { path: ['endAt'], message: 'End must be after start' })
  .refine((v) => v.discountType !== 'PERCENTAGE' || v.discountValue <= 100, { path: ['discountValue'], message: 'A percentage discount must be at most 100' });
type OfferValues = z.infer<typeof offerSchema>;

function blank(): OfferValues {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 30 * 86_400_000);
  return {
    title: '',
    description: '',
    imageUrl: '',
    discountType: 'PERCENTAGE',
    discountValue: 10,
    maxDiscount: '',
    minBookingAmount: '',
    applicablePlan: 'ANY',
    firstBookingOnly: false,
    terms: '',
    startAt: toLocalInput(start.toISOString()),
    endAt: toLocalInput(end.toISOString()),
    active: true,
    priority: 0,
    targetType: 'ALL_USERS',
    targetIds: [],
  };
}

function offerState(o: Offer): 'LIVE' | 'SCHEDULED' | 'ENDED' | 'INACTIVE' {
  if (!o.active) return 'INACTIVE';
  if (o.live) return 'LIVE';
  return new Date(o.startAt).getTime() > Date.now() ? 'SCHEDULED' : 'ENDED';
}

export function describeDiscount(o: Pick<Offer, 'discountType' | 'discountValue' | 'maxDiscount' | 'minBookingAmount'>) {
  const main = o.discountType === 'PERCENTAGE' ? `${Number(o.discountValue)}% off` : `${formatMoney(o.discountValue)} off`;
  const cap = o.discountType === 'PERCENTAGE' && o.maxDiscount ? ` (up to ${formatMoney(o.maxDiscount)})` : '';
  const min = o.minBookingAmount ? ` on bookings over ${formatMoney(o.minBookingAmount)}` : '';
  return main + cap + min;
}

function Field({ id, label, required, error, hint, children, className }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('grid gap-2', className)}>
      <Label htmlFor={id}>
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {(error || hint) && <p className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>{error ?? hint}</p>}
    </div>
  );
}

function OfferForm({ offer, open, onOpenChange }: { offer: Offer | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveOffer();
  const form = useForm<OfferValues>({ resolver: zodResolver(offerSchema), defaultValues: blank() });
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.reset(
      offer
        ? {
            title: offer.title,
            description: offer.description ?? '',
            imageUrl: offer.imageUrl ?? '',
            discountType: offer.discountType,
            discountValue: Number(offer.discountValue),
            maxDiscount: offer.maxDiscount ?? '',
            minBookingAmount: offer.minBookingAmount ?? '',
            applicablePlan: offer.applicablePlan ?? 'ANY',
            firstBookingOnly: offer.firstBookingOnly,
            terms: offer.terms ?? '',
            startAt: toLocalInput(offer.startAt),
            endAt: toLocalInput(offer.endAt),
            active: offer.active,
            priority: offer.priority,
            targetType: offer.targetType ?? 'ALL_USERS',
            targetIds: offer.targetIds ?? [],
          }
        : blank(),
    );
  }, [open, offer, form]);
  const { errors } = form.formState;
  const type = form.watch('discountType');
  const targetType = form.watch('targetType');

  const submit = form.handleSubmit((v) => {
    const body: OfferInput = {
      title: v.title.trim(),
      description: v.description.trim() || null,
      imageUrl: v.imageUrl.trim() || null,
      discountType: v.discountType,
      discountValue: v.discountValue,
      maxDiscount: v.discountType === 'PERCENTAGE' && v.maxDiscount !== '' ? Number(v.maxDiscount) : null,
      minBookingAmount: v.minBookingAmount === '' ? null : Number(v.minBookingAmount),
      applicablePlan: v.applicablePlan,
      firstBookingOnly: v.firstBookingOnly,
      terms: v.terms.trim() || null,
      startAt: fromLocalInput(v.startAt),
      endAt: fromLocalInput(v.endAt),
      active: v.active,
      priority: v.priority,
      targetType: v.targetType,
      targetIds: v.targetType === 'ALL_USERS' ? [] : v.targetIds,
    };
    save.mutate(
      { id: offer?.id, body },
      {
        onSuccess: () => onOpenChange(false),
        onError: (e) => {
          if (isApiError(e) && e.fieldErrors.length) {
            for (const fe of e.fieldErrors) {
              const field = fe.field === 'windowValid' ? 'endAt' : fe.field === 'percentageValid' ? 'discountValue' : fe.field;
              form.setError(field as keyof OfferValues, { message: fe.message });
            }
            return;
          }
          toastError(e, 'Could not save the offer');
        },
      },
    );
  });

  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <form onSubmit={submit} noValidate className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{offer ? `Edit “${offer.title}”` : 'New offer'}</SheetTitle>
            <SheetDescription>Live offers show in the student app and are applied automatically to eligible booking prices.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            <Field id="o-title" label="Title" required error={errors.title?.message}>
              <Input id="o-title" placeholder="Flat 50% off" aria-invalid={!!errors.title} {...form.register('title')} />
            </Field>
            <Field id="o-desc" label="Description" error={errors.description?.message}>
              <Textarea id="o-desc" rows={3} maxLength={1000} {...form.register('description')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="o-type" label="Discount type" required>
                <NativeSelect id="o-type" {...form.register('discountType')}>
                  <option value="PERCENTAGE">Percentage</option>
                  <option value="FLAT">Flat amount (₹)</option>
                </NativeSelect>
              </Field>
              <Field id="o-value" label={type === 'PERCENTAGE' ? 'Percent off' : 'Rupees off'} required error={errors.discountValue?.message}>
                <Input id="o-value" type="number" step="0.01" min={0.01} max={type === 'PERCENTAGE' ? 100 : undefined} aria-invalid={!!errors.discountValue} {...form.register('discountValue')} />
              </Field>
              {type === 'PERCENTAGE' && (
                <Field id="o-cap" label="Maximum discount (₹)" error={errors.maxDiscount?.message} hint="Optional cap">
                  <Input id="o-cap" type="number" step="0.01" min={0.01} {...form.register('maxDiscount')} />
                </Field>
              )}
              <Field id="o-min" label="Minimum booking (₹)" error={errors.minBookingAmount?.message} hint="Before discount; optional">
                <Input id="o-min" type="number" step="0.01" min={0} {...form.register('minBookingAmount')} />
              </Field>
              <Field id="o-plan" label="Applies to">
                <NativeSelect id="o-plan" {...form.register('applicablePlan')}>
                  <option value="ANY">Any plan</option>
                  <option value="DAILY">Daily bookings</option>
                  <option value="MONTHLY">Monthly bookings</option>
                </NativeSelect>
              </Field>
              <Field id="o-prio" label="Priority" error={errors.priority?.message} hint="Higher shows first">
                <Input id="o-prio" type="number" step={1} {...form.register('priority')} />
              </Field>
              <Field id="o-start" label="Starts" required error={errors.startAt?.message}>
                <Input id="o-start" type="datetime-local" {...form.register('startAt')} />
              </Field>
              <Field id="o-end" label="Ends" required error={errors.endAt?.message}>
                <Input id="o-end" type="datetime-local" {...form.register('endAt')} />
              </Field>
            </div>
            <Field id="o-target" label="Audience" hint="Who can see and use this offer. Checked again by the server when a booking is priced.">
              <NativeSelect
                id="o-target"
                value={targetType}
                onChange={(e) => {
                  form.setValue('targetType', e.target.value as OfferTargetType, { shouldDirty: true });
                  form.setValue('targetIds', [], { shouldDirty: true });
                }}
              >
                {(Object.keys(TARGET_LABEL) as OfferTargetType[]).map((t) => (
                  <option key={t} value={t}>
                    {TARGET_LABEL[t]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {targetType !== 'ALL_USERS' && (
              <Field id="o-target-ids" label={TARGET_LABEL[targetType]} required error={errors.targetIds?.message}>
                <TargetPicker
                  key={targetType}
                  id="o-target-ids"
                  kind={targetType}
                  value={form.watch('targetIds')}
                  onChange={(ids) => form.setValue('targetIds', ids, { shouldDirty: true, shouldValidate: true })}
                  disabled={save.isPending}
                />
              </Field>
            )}
            <Field id="o-img" label="Banner image" error={errors.imageUrl?.message} hint="Optional">
              <ImageUploadField
                id="o-img"
                value={form.watch('imageUrl')}
                onChange={(url) => form.setValue('imageUrl', url, { shouldDirty: true, shouldValidate: true })}
                onUploadingChange={setUploading}
                disabled={save.isPending}
              />
            </Field>
            <Field id="o-terms" label="Terms" error={errors.terms?.message}>
              <Textarea id="o-terms" rows={2} maxLength={1000} placeholder="Valid on your first booking only." {...form.register('terms')} />
            </Field>
            <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <span>
                <span className="block text-sm font-medium">First booking only</span>
                <span className="block text-xs text-muted-foreground">Only for a student’s first confirmed booking.</span>
              </span>
              <Switch checked={form.watch('firstBookingOnly')} onCheckedChange={(v) => form.setValue('firstBookingOnly', v, { shouldDirty: true })} />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <span>
                <span className="block text-sm font-medium">Enabled</span>
                <span className="block text-xs text-muted-foreground">Enabled offers go live between their start and end.</span>
              </span>
              <Switch checked={form.watch('active')} onCheckedChange={(v) => form.setValue('active', v, { shouldDirty: true })} />
            </label>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={uploading}>
              {offer ? 'Save changes' : 'Create offer'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export default function OffersPage() {
  const [page, setPage] = useState(0);
  const { data, isLoading, error, refetch, isFetching } = useOffers({ page, size: 20 });
  const [editing, setEditing] = useState<Offer | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [archiving, setArchiving] = useState<Offer | null>(null);
  const toggle = useSetOfferActive();
  const archive = useArchiveOffer();
  const openForm = (o: Offer | null) => {
    setEditing(o);
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Offers"
        description="Discounts shown in the student app and applied to booking prices while live."
        actions={
          <Button onClick={() => openForm(null)}>
            <Plus /> New offer
          </Button>
        }
      />
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : !data?.content.length ? (
        <Card>
          <EmptyState
            icon={<BadgePercent className="size-6" />}
            title="No offers yet"
            description="Create a first-booking discount or a seasonal offer."
            action={
              <Button size="sm" onClick={() => openForm(null)}>
                <Plus /> New offer
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className={cn('grid gap-4 md:grid-cols-2 xl:grid-cols-3', isFetching && 'opacity-70')}>
            {data.content.map((o) => (
              <Card key={o.id} className="flex flex-col overflow-hidden">
                {o.imageUrl && <img src={o.imageUrl} alt="" loading="lazy" className="h-28 w-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{o.title}</h3>
                    <StatusBadge status={offerState(o)} />
                  </div>
                  <div className="text-lg font-semibold text-primary">{describeDiscount(o)}</div>
                  {o.description && <p className="line-clamp-2 text-sm text-muted-foreground">{o.description}</p>}
                  <div className="flex flex-wrap gap-1.5">
                    {o.applicablePlan && o.applicablePlan !== 'ANY' && <Badge>{humanize(o.applicablePlan)} only</Badge>}
                    {o.firstBookingOnly && <Badge tone="violet">First booking</Badge>}
                    {o.targetType && o.targetType !== 'ALL_USERS' && (
                      <Badge tone="info">
                        {TARGET_LABEL[o.targetType]} · {o.targetIds?.length ?? 0}
                      </Badge>
                    )}
                    {o.priority !== 0 && <Badge tone="neutral">Priority {o.priority}</Badge>}
                  </div>
                  <div className="mt-auto text-xs text-muted-foreground tabular">
                    {formatDateTime(o.startAt)} → {formatDateTime(o.endAt)}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    <Button size="sm" variant="outline" onClick={() => openForm(o)}>
                      <Pencil /> Edit
                    </Button>
                    <Button size="sm" variant="outline" loading={toggle.isPending && toggle.variables?.id === o.id} onClick={() => toggle.mutate(o)}>
                      {o.active ? <PowerOff /> : <Power />} {o.active ? 'Disable' : 'Enable'}
                    </Button>
                    <Button size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" onClick={() => setArchiving(o)}>
                      <Archive /> Archive
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
          {data.totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
              Page {page + 1} of {data.totalPages}
              <Button size="sm" variant="outline" disabled={data.first} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={data.last} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
      <OfferForm offer={editing} open={formOpen} onOpenChange={setFormOpen} />
      <ConfirmDialog
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Archive “${archiving?.title}”?`}
        description="It disappears from the student app and this list. Bookings that already used it keep their discount."
        confirmLabel="Archive"
        destructive
        pending={archive.isPending}
        onConfirm={() => archiving && archive.mutate(archiving, { onSettled: () => setArchiving(null) })}
      />
    </div>
  );
}
