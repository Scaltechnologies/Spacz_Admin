import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowDown, ArrowUp, CheckCircle2, GalleryHorizontal, Pencil, Plus, Power, PowerOff, Trash2, XCircle } from 'lucide-react';
import { useBannerAction, useBanners, useReorderBanners, useSaveBanner, type Banner, type BannerAudience, type BannerStatus } from './banners-api';
import { ImageUploadField } from '@/components/shared/ImageUploadField';
import { PageHeader } from '@/components/shared/layout-bits';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { ReasonDialog } from '@/components/shared/ReasonDialog';
import { TargetPicker } from '@/components/shared/TargetPicker';
import { Callout, EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, NativeSelect, Skeleton, Switch } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

function toLocalInput(iso: string | null | undefined) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string) => new Date(v).toISOString();

/** Mirrors BannerRequest bean validation. */
const schema = z
  .object({
    title: z.string().trim().min(1, 'Title is required').max(120, 'At most 120 characters'),
    description: z.string().max(500, 'At most 500 characters'),
    imageUrl: z.string().trim().min(1, 'Upload an image').url('Upload an image').max(500),
    audience: z.enum(['ALL_USERS', 'STUDY_HALLS']),
    studyHallIds: z.array(z.number().int().positive()).max(200, 'At most 200 study halls'),
    startAt: z.string().min(1, 'Start is required'),
    endAt: z.string().min(1, 'Expiry is required'),
    active: z.boolean(),
    displayOrder: z.coerce.number().int('Whole number').min(0, 'Cannot be negative').max(10_000),
  })
  .refine((v) => !v.startAt || !v.endAt || new Date(v.endAt) > new Date(v.startAt), { path: ['endAt'], message: 'Expiry must be after start' })
  .refine((v) => v.audience !== 'STUDY_HALLS' || v.studyHallIds.length > 0, { path: ['studyHallIds'], message: 'Pick at least one study hall' });
type Values = z.infer<typeof schema>;

function blank(nextOrder: number): Values {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  return {
    title: '',
    description: '',
    imageUrl: '',
    audience: 'ALL_USERS',
    studyHallIds: [],
    startAt: toLocalInput(start.toISOString()),
    endAt: toLocalInput(new Date(start.getTime() + 14 * 86_400_000).toISOString()),
    active: true,
    displayOrder: nextOrder,
  };
}

function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {(error || hint) && <p className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>{error ?? hint}</p>}
    </div>
  );
}

function BannerForm({ banner, nextOrder, open, onOpenChange }: { banner: Banner | null; nextOrder: number; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveBanner();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: blank(nextOrder) });
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.reset(
      banner
        ? {
            title: banner.title,
            description: banner.description ?? '',
            imageUrl: banner.imageUrl,
            audience: banner.audience,
            studyHallIds: banner.studyHallIds,
            startAt: toLocalInput(banner.startAt),
            endAt: toLocalInput(banner.endAt),
            active: banner.active,
            displayOrder: banner.displayOrder,
          }
        : blank(nextOrder),
    );
  }, [open, banner, nextOrder, form]);
  const { errors } = form.formState;
  const audience = form.watch('audience');

  const submit = form.handleSubmit((v) =>
    save.mutate(
      {
        id: banner?.id,
        body: {
          title: v.title.trim(),
          description: v.description.trim() || null,
          imageUrl: v.imageUrl.trim(),
          audience: v.audience,
          studyHallIds: v.audience === 'STUDY_HALLS' ? v.studyHallIds : [],
          startAt: fromLocalInput(v.startAt),
          endAt: fromLocalInput(v.endAt),
          active: v.active,
          displayOrder: v.displayOrder,
        },
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (e) => {
          if (isApiError(e) && e.fieldErrors.length) {
            for (const fe of e.fieldErrors) {
              const field = fe.field === 'windowValid' ? 'endAt' : fe.field === 'audienceValid' ? 'studyHallIds' : fe.field;
              form.setError(field as keyof Values, { message: fe.message });
            }
            return;
          }
          toastError(e, 'Could not save the banner');
        },
      },
    ),
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <form onSubmit={submit} noValidate className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{banner ? `Edit “${banner.title}”` : 'New banner'}</SheetTitle>
            <SheetDescription>Enabled, approved banners show on the student app’s home screen (and on targeted halls) between their start and expiry.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            {banner?.submittedByVendorId != null && (
              <Callout tone="info" title="Submitted by a vendor">
                Saving your edits keeps its current review status.
              </Callout>
            )}
            <Field id="b-img" label="Image" required error={errors.imageUrl?.message} hint="Wide image, about 3:1">
              <ImageUploadField
                id="b-img"
                value={form.watch('imageUrl')}
                onChange={(url) => form.setValue('imageUrl', url, { shouldDirty: true, shouldValidate: true })}
                onUploadingChange={setUploading}
                disabled={save.isPending}
              />
            </Field>
            <Field id="b-title" label="Title" required error={errors.title?.message}>
              <Input id="b-title" aria-invalid={!!errors.title} {...form.register('title')} />
            </Field>
            <Field id="b-desc" label="Description" error={errors.description?.message}>
              <Textarea id="b-desc" rows={3} maxLength={500} {...form.register('description')} />
            </Field>
            <Field id="b-aud" label="Audience">
              <NativeSelect
                id="b-aud"
                value={audience}
                onChange={(e) => {
                  form.setValue('audience', e.target.value as BannerAudience, { shouldDirty: true });
                  if (e.target.value === 'ALL_USERS') form.setValue('studyHallIds', [], { shouldDirty: true });
                }}
              >
                <option value="ALL_USERS">All students</option>
                <option value="STUDY_HALLS">Students viewing selected study halls</option>
              </NativeSelect>
            </Field>
            {audience === 'STUDY_HALLS' && (
              <Field id="b-halls" label="Study halls" required error={errors.studyHallIds?.message}>
                <TargetPicker
                  id="b-halls"
                  kind="STUDY_HALLS"
                  value={form.watch('studyHallIds')}
                  onChange={(ids) => form.setValue('studyHallIds', ids, { shouldDirty: true, shouldValidate: true })}
                  disabled={save.isPending}
                />
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="b-start" label="Starts" required error={errors.startAt?.message}>
                <Input id="b-start" type="datetime-local" {...form.register('startAt')} />
              </Field>
              <Field id="b-end" label="Expires" required error={errors.endAt?.message}>
                <Input id="b-end" type="datetime-local" {...form.register('endAt')} />
              </Field>
              <Field id="b-order" label="Display order" error={errors.displayOrder?.message} hint="Lower shows first">
                <Input id="b-order" type="number" min={0} step={1} {...form.register('displayOrder')} />
              </Field>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <span>
                <span className="block text-sm font-medium">Enabled</span>
                <span className="block text-xs text-muted-foreground">Disabled banners never show, even inside their dates.</span>
              </span>
              <Switch checked={form.watch('active')} onCheckedChange={(v) => form.setValue('active', v, { shouldDirty: true })} />
            </label>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={uploading}>
              {banner ? 'Save changes' : 'Create banner'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

const STATUS_TONE: Record<BannerStatus, 'warning' | 'success' | 'danger'> = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger' };
const FILTERS: { value: BannerStatus | undefined; label: string }[] = [
  { value: undefined, label: 'All' },
  { value: 'PENDING', label: 'Awaiting approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
];

function stateLabel(b: Banner) {
  if (b.status !== 'APPROVED') return null;
  if (!b.active) return { label: 'Disabled', tone: 'neutral' as const };
  if (b.live) return { label: 'Live', tone: 'success' as const };
  return new Date(b.startAt).getTime() > Date.now() ? { label: 'Scheduled', tone: 'info' as const } : { label: 'Expired', tone: 'neutral' as const };
}

export default function BannersPage() {
  const [status, setStatus] = useState<BannerStatus | undefined>(undefined);
  const { data, isLoading, error, refetch, isFetching } = useBanners(status);
  const pending = useBanners('PENDING');
  const all = useBanners();
  const action = useBannerAction();
  const reorder = useReorderBanners();
  const [editing, setEditing] = useState<Banner | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [rejecting, setRejecting] = useState<Banner | null>(null);
  const [deleting, setDeleting] = useState<Banner | null>(null);
  const openForm = (b: Banner | null) => {
    setEditing(b);
    setFormOpen(true);
  };
  const nextOrder = (all.data ?? []).reduce((m, b) => Math.max(m, b.displayOrder + 1), 0);

  /** Reorders across every banner (the backend stores one global order), moving `b` one step. */
  function move(b: Banner, dir: -1 | 1) {
    const ids = (all.data ?? []).map((x) => x.id);
    const i = ids.indexOf(b.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    reorder.mutate(ids);
  }
  const allIds = (all.data ?? []).map((x) => x.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Banners"
        description="Promotional banners in the student app. Vendor-submitted banners show only after you approve them."
        actions={
          <Button onClick={() => openForm(null)}>
            <Plus /> New banner
          </Button>
        }
      />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <Button key={f.label} size="sm" role="tab" aria-selected={status === f.value} variant={status === f.value ? 'default' : 'outline'} onClick={() => setStatus(f.value)}>
            {f.label}
            {f.value === 'PENDING' && !!pending.data?.length && <Badge tone="warning">{pending.data.length}</Badge>}
          </Button>
        ))}
      </div>
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : !data?.length ? (
        <Card>
          <EmptyState
            icon={<GalleryHorizontal className="size-6" />}
            title={status === 'PENDING' ? 'Nothing awaiting approval' : 'No banners yet'}
            description={status === 'PENDING' ? 'Vendor submissions appear here.' : 'Create a banner to promote an offer or a study hall.'}
          />
        </Card>
      ) : (
        <div className={cn('grid gap-4 md:grid-cols-2 xl:grid-cols-3', isFetching && 'opacity-70')}>
          {data.map((b) => {
            const state = stateLabel(b);
            const idx = allIds.indexOf(b.id);
            const busy = action.isPending && action.variables?.banner.id === b.id;
            return (
              <Card key={b.id} className="flex flex-col overflow-hidden">
                <img src={b.imageUrl} alt="" loading="lazy" className="aspect-[3/1] w-full bg-muted object-cover" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{b.title}</h3>
                    <div className="flex shrink-0 gap-1">
                      {b.status !== 'APPROVED' && <Badge tone={STATUS_TONE[b.status]}>{b.status === 'PENDING' ? 'Awaiting approval' : 'Rejected'}</Badge>}
                      {state && <Badge tone={state.tone}>{state.label}</Badge>}
                    </div>
                  </div>
                  {b.description && <p className="line-clamp-2 text-sm text-muted-foreground">{b.description}</p>}
                  {b.status === 'REJECTED' && b.rejectionReason && <p className="text-xs text-destructive">Reason: {b.rejectionReason}</p>}
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="neutral">{b.audience === 'ALL_USERS' ? 'All students' : `${b.studyHallIds.length} study hall${b.studyHallIds.length === 1 ? '' : 's'}`}</Badge>
                    {b.submittedByVendorId != null && <Badge tone="violet">Vendor #{b.submittedByVendorId}</Badge>}
                    <Badge tone="neutral">Order {b.displayOrder}</Badge>
                  </div>
                  <div className="mt-auto text-xs text-muted-foreground tabular">
                    {formatDateTime(b.startAt)} → {formatDateTime(b.endAt)}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t pt-3">
                    {b.status === 'PENDING' && (
                      <>
                        <Button size="sm" variant="success" loading={busy && action.variables?.action === 'approve'} onClick={() => action.mutate({ banner: b, action: 'approve' })}>
                          <CheckCircle2 /> Approve
                        </Button>
                        <Button size="sm" variant="destructive-outline" onClick={() => setRejecting(b)}>
                          <XCircle /> Reject
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="outline" onClick={() => openForm(b)}>
                      <Pencil /> Edit
                    </Button>
                    {b.status === 'APPROVED' && (
                      <Button size="sm" variant="outline" loading={busy && action.variables?.action === 'toggle'} onClick={() => action.mutate({ banner: b, action: 'toggle' })}>
                        {b.active ? <PowerOff /> : <Power />} {b.active ? 'Disable' : 'Enable'}
                      </Button>
                    )}
                    <div className="ml-auto flex gap-1">
                      <Button size="icon-sm" variant="ghost" aria-label="Move earlier" disabled={idx <= 0 || reorder.isPending} onClick={() => move(b, -1)}>
                        <ArrowUp />
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label="Move later" disabled={idx < 0 || idx >= allIds.length - 1 || reorder.isPending} onClick={() => move(b, 1)}>
                        <ArrowDown />
                      </Button>
                      <Button size="icon-sm" variant="ghost" className="text-destructive hover:text-destructive" aria-label={`Delete ${b.title}`} onClick={() => setDeleting(b)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <BannerForm banner={editing} nextOrder={nextOrder} open={formOpen} onOpenChange={setFormOpen} />
      <ReasonDialog
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title={`Reject “${rejecting?.title}”?`}
        description="The vendor sees this reason in the Partner app and can edit and resubmit."
        confirmLabel="Reject banner"
        pending={action.isPending}
        onConfirm={(reason) => rejecting && action.mutate({ banner: rejecting, action: 'reject', reason }, { onSuccess: () => setRejecting(null) })}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete “${deleting?.title}”?`}
        description="It is removed from the student app straight away. This cannot be undone."
        confirmLabel="Delete"
        destructive
        pending={action.isPending}
        onConfirm={() => deleting && action.mutate({ banner: deleting, action: 'delete' }, { onSettled: () => setDeleting(null) })}
      />
    </div>
  );
}
