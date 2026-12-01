import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, CheckCircle2, ImageUp, Layers, Search, Send, Store } from 'lucide-react';
import { useHall } from './api';
import { hallCreateApi, useHallFloors, useHallStep, type DayHoursInput, type HallDetailsInput } from './create-api';
import { useVendors } from '@/features/vendors/api';
import { vendorName } from '@/features/vendors/components';
import { useAmenities, usePrograms } from '@/features/catalog/api';
import { PageHeader } from '@/components/shared/layout-bits';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Callout, EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, NativeSelect, Skeleton, Switch } from '@/components/ui/primitives';
import { isApiError } from '@/lib/api/errors';
import { toastSuccess } from '@/lib/api/mutations';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { DayOfWeek, StudyHallDetail, VendorProfile } from '@/lib/api/types';

const DAYS: DayOfWeek[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const PHONE = /^\+?[0-9]{10,15}$/;
const optionalNumber = (min: number, max: number) => z.union([z.literal(''), z.coerce.number().min(min).max(max)]);
const optionalPrice = z.union([z.literal(''), z.coerce.number().positive('Must be more than 0').max(99_999_999)]);

/** Mirrors CreateStudyHallRequest bean validation (the server checks again). */
const detailsSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(150),
    description: z.string().max(4000),
    addressLine: z.string().trim().min(1, 'Address is required').max(255),
    city: z.string().trim().min(1, 'City is required').max(80),
    state: z.string().trim().min(1, 'State is required').max(80),
    pincode: z.union([z.literal(''), z.string().trim().regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit pincode')]),
    latitude: optionalNumber(-90, 90),
    longitude: optionalNumber(-180, 180),
    contactPhone: z.union([z.literal(''), z.string().trim().regex(PHONE, 'Enter a valid phone number')]),
    alternatePhone: z.union([z.literal(''), z.string().trim().regex(PHONE, 'Enter a valid phone number')]),
    contactEmail: z.union([z.literal(''), z.string().trim().email('Enter a valid email').max(254)]),
    pricePerDay: z.coerce.number({ invalid_type_error: 'Enter a price' }).positive('Must be more than 0').max(99_999_999),
    pricePerMonth: optionalPrice,
    rules: z.string().max(4000),
    openingTime: z.string().regex(/^\d{2}:\d{2}$/, 'Required'),
    closingTime: z.string().regex(/^\d{2}:\d{2}$/, 'Required'),
  })
  .refine((v) => v.closingTime > v.openingTime, { path: ['closingTime'], message: 'Closing must be after opening' })
  .refine((v) => (v.latitude === '') === (v.longitude === ''), { path: ['longitude'], message: 'Give both latitude and longitude, or neither' });
type DetailsValues = z.infer<typeof detailsSchema>;

const EMPTY: DetailsValues = {
  name: '',
  description: '',
  addressLine: '',
  city: '',
  state: '',
  pincode: '',
  latitude: '',
  longitude: '',
  contactPhone: '',
  alternatePhone: '',
  contactEmail: '',
  pricePerDay: 150,
  pricePerMonth: '',
  rules: '',
  openingTime: '06:00',
  closingTime: '22:00',
};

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

function Step({ n, title, description, done, children }: { n: number; title: string; description?: string; done?: boolean; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className={cn('grid size-6 place-items-center rounded-full border text-xs tabular', done && 'border-success bg-success text-white')}>
            {done ? <CheckCircle2 className="size-4" /> : n}
          </span>
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------

function VendorStep({ vendor, onPick, locked }: { vendor: VendorProfile | null; onPick: (v: VendorProfile) => void; locked: boolean }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  const { data, isLoading } = useVendors({ search: search || undefined, status: 'APPROVED', size: 8 }, { enabled: !locked });

  if (locked && vendor) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <Store className="size-4 text-muted-foreground" /> <span className="font-medium">{vendorName(vendor)}</span>
        <span className="text-muted-foreground">· the hall is created on this vendor’s account</span>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input className="pl-8" placeholder="Search approved vendors" aria-label="Search vendors" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border" role="listbox">
        {isLoading ? (
          <li className="p-2">
            <Skeleton className="h-8 w-full" />
          </li>
        ) : !data?.content.length ? (
          <li className="p-3 text-xs text-muted-foreground">No approved vendors match. Only approved vendors can list halls.</li>
        ) : (
          data.content.map(({ profile }) => (
            <li key={profile.vendorId}>
              <button
                type="button"
                role="option"
                aria-selected={vendor?.vendorId === profile.vendorId}
                onClick={() => onPick(profile)}
                className={cn('flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted', vendor?.vendorId === profile.vendorId && 'bg-primary-soft')}
              >
                <Store className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{vendorName(profile)}</span>
                <span className="text-xs text-muted-foreground">{profile.city}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function DetailsStep({ vendorId, hall, onSaved }: { vendorId: number; hall: StudyHallDetail | null; onSaved: (h: StudyHallDetail) => void }) {
  const form = useForm<DetailsValues>({ resolver: zodResolver(detailsSchema), defaultValues: EMPTY });
  const save = useHallStep(hall?.id ?? null, (body: HallDetailsInput): Promise<StudyHallDetail> => (hall ? hallCreateApi.update(vendorId, hall.id, body) : hallCreateApi.create(vendorId, body)), 'Could not save the study hall');
  const { errors } = form.formState;

  const submit = form.handleSubmit((v) => {
    const body: HallDetailsInput = {
      name: v.name.trim(),
      description: v.description.trim() || null,
      addressLine: v.addressLine.trim(),
      city: v.city.trim(),
      state: v.state.trim(),
      pincode: v.pincode.trim() || null,
      latitude: v.latitude === '' ? null : Number(v.latitude),
      longitude: v.longitude === '' ? null : Number(v.longitude),
      contactPhone: v.contactPhone.trim() || null,
      alternatePhone: v.alternatePhone.trim() || null,
      contactEmail: v.contactEmail.trim() || null,
      pricePerDay: v.pricePerDay,
      pricePerMonth: v.pricePerMonth === '' ? null : Number(v.pricePerMonth),
      rules: v.rules.trim() || null,
      openingTime: v.openingTime,
      closingTime: v.closingTime,
    };
    save.mutate(body, {
      onSuccess: (h) => {
        toastSuccess(hall ? 'Details saved' : `“${h.name}” created as a draft`, hall ? undefined : 'Add photos, seats and hours, then submit it for approval.');
        onSaved(h);
      },
      onError: (e) => {
        if (isApiError(e) && e.fieldErrors.length) {
          for (const fe of e.fieldErrors) {
            const field = fe.field === 'hoursValid' ? 'closingTime' : fe.field === 'locationComplete' ? 'longitude' : fe.field;
            form.setError(field as keyof DetailsValues, { message: fe.message });
          }
        }
      },
    });
  });
  const reg = (k: keyof DetailsValues) => ({ id: `h-${k}`, 'aria-invalid': !!errors[k], ...form.register(k) });

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="h-name" label="Hall name" required error={errors.name?.message} className="sm:col-span-2">
          <Input placeholder="Focus Hall - Ameerpet" {...reg('name')} />
        </Field>
        <Field id="h-description" label="Description" error={errors.description?.message} className="sm:col-span-2">
          <Textarea rows={3} maxLength={4000} {...reg('description')} />
        </Field>
        <Field id="h-addressLine" label="Address" required error={errors.addressLine?.message} className="sm:col-span-2">
          <Input {...reg('addressLine')} />
        </Field>
        <Field id="h-city" label="City" required error={errors.city?.message}>
          <Input {...reg('city')} />
        </Field>
        <Field id="h-state" label="State" required error={errors.state?.message}>
          <Input {...reg('state')} />
        </Field>
        <Field id="h-pincode" label="Pincode" error={errors.pincode?.message}>
          <Input inputMode="numeric" maxLength={6} {...reg('pincode')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id="h-latitude" label="Latitude" error={errors.latitude?.message}>
            <Input inputMode="decimal" placeholder="17.4375" {...reg('latitude')} />
          </Field>
          <Field id="h-longitude" label="Longitude" error={errors.longitude?.message} hint="Enables Near Me">
            <Input inputMode="decimal" placeholder="78.4482" {...reg('longitude')} />
          </Field>
        </div>
        <Field id="h-contactPhone" label="Contact phone" error={errors.contactPhone?.message}>
          <Input type="tel" placeholder="+919812345678" {...reg('contactPhone')} />
        </Field>
        <Field id="h-alternatePhone" label="Alternate phone" error={errors.alternatePhone?.message}>
          <Input type="tel" {...reg('alternatePhone')} />
        </Field>
        <Field id="h-contactEmail" label="Contact email" error={errors.contactEmail?.message} className="sm:col-span-2">
          <Input type="email" {...reg('contactEmail')} />
        </Field>
        <Field id="h-pricePerDay" label="Price per day (₹)" required error={errors.pricePerDay?.message}>
          <Input type="number" step="0.01" min={0.01} {...reg('pricePerDay')} />
        </Field>
        <Field id="h-pricePerMonth" label="Price per month (₹)" error={errors.pricePerMonth?.message} hint="Optional; enables monthly bookings">
          <Input type="number" step="0.01" min={0.01} {...reg('pricePerMonth')} />
        </Field>
        <Field id="h-openingTime" label="Opens" required error={errors.openingTime?.message} hint="Same for every day; adjust per day below">
          <Input type="time" {...reg('openingTime')} />
        </Field>
        <Field id="h-closingTime" label="Closes" required error={errors.closingTime?.message}>
          <Input type="time" {...reg('closingTime')} />
        </Field>
        <Field id="h-rules" label="House rules" error={errors.rules?.message} className="sm:col-span-2">
          <Textarea rows={3} maxLength={4000} {...reg('rules')} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          {hall ? 'Save details' : 'Create draft hall'}
        </Button>
      </div>
    </form>
  );
}

function PhotosStep({ vendorId, hall }: { vendorId: number; hall: StudyHallDetail }) {
  const input = useRef<HTMLInputElement>(null);
  const [cover, setCover] = useState(!hall.images?.length);
  const upload = useHallStep(hall.id, async (files: File[]) => {
    for (const [i, f] of files.entries()) await hallCreateApi.image(vendorId, hall.id, f, cover && i === 0);
  }, 'Could not upload the photo');
  useEffect(() => setCover(!hall.images?.length), [hall.images?.length]);

  return (
    <div className="grid gap-4">
      {hall.images?.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {hall.images.map((img) => (
            <div key={img.id} className="relative overflow-hidden rounded-lg border">
              <img src={img.url} alt="" className="aspect-[4/3] w-full object-cover" />
              {img.cover && <span className="absolute top-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">Cover</span>}
            </div>
          ))}
        </div>
      ) : (
        <EmptyState className="py-6" icon={<ImageUp className="size-6" />} title="No photos yet" description="JPEG or PNG. The first photo becomes the cover." />
      )}
      <div className="flex flex-wrap items-center gap-4">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) upload.mutate(files, { onSuccess: () => toastSuccess(files.length === 1 ? 'Photo uploaded' : `${files.length} photos uploaded`) });
          }}
        />
        <Button type="button" variant="outline" loading={upload.isPending} onClick={() => input.current?.click()}>
          <ImageUp /> Upload photos
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={cover} onCheckedChange={setCover} /> Use the first as cover
        </label>
      </div>
    </div>
  );
}

function CatalogStep({ vendorId, hall }: { vendorId: number; hall: StudyHallDetail }) {
  const amenities = useAmenities();
  const programs = usePrograms({ active: true, size: 200 });
  const [aIds, setAIds] = useState<number[]>([]);
  const [pIds, setPIds] = useState<number[]>([]);
  useEffect(() => setAIds((hall.amenities ?? []).map((a) => a.id)), [hall.amenities]);
  useEffect(() => setPIds((hall.programs ?? []).map((p) => p.programId)), [hall.programs]);
  const save = useHallStep(hall.id, async () => {
    await hallCreateApi.amenities(vendorId, hall.id, aIds);
    await hallCreateApi.programs(vendorId, hall.id, pIds);
  }, 'Could not save amenities and exams');
  const toggle = (list: number[], set: (v: number[]) => void, id: number) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const chips = (items: { id: number; name: string }[] | undefined, selected: number[], set: (v: number[]) => void, loading: boolean) =>
    loading ? (
      <Skeleton className="h-10 w-full" />
    ) : (
      <div className="flex flex-wrap gap-2">
        {(items ?? []).map((it) => (
          <button
            key={it.id}
            type="button"
            aria-pressed={selected.includes(it.id)}
            onClick={() => toggle(selected, set, it.id)}
            className={cn('rounded-full border px-3 py-1 text-sm', selected.includes(it.id) ? 'border-primary bg-primary-soft text-primary' : 'hover:bg-muted')}
          >
            {it.name}
          </button>
        ))}
      </div>
    );

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Label>Amenities</Label>
        {chips(amenities.data?.filter((a) => a.active), aIds, setAIds, amenities.isLoading)}
      </div>
      <div className="grid gap-2">
        <Label>Exams / programs prepared for</Label>
        {chips(programs.data?.content, pIds, setPIds, programs.isLoading)}
      </div>
      <div className="flex justify-end">
        <Button type="button" loading={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => toastSuccess('Amenities and exams saved') })}>
          Save
        </Button>
      </div>
    </div>
  );
}

function HoursStep({ vendorId, hall }: { vendorId: number; hall: StudyHallDetail }) {
  const fromHall = (): DayHoursInput[] =>
    DAYS.map((d) => {
      const h = hall.operatingHours?.find((x) => x.dayOfWeek === d);
      return { dayOfWeek: d, openTime: h?.openTime?.slice(0, 5) ?? '06:00', closeTime: h?.closeTime?.slice(0, 5) ?? '22:00', closed: h ? h.closed : false };
    });
  const [days, setDays] = useState<DayHoursInput[]>(fromHall);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDays(fromHall()), [hall.operatingHours]);
  const save = useHallStep(hall.id, (d: DayHoursInput[]) => hallCreateApi.hours(vendorId, hall.id, d), 'Could not save the hours');
  const set = (i: number, patch: Partial<DayHoursInput>) => setDays((all) => all.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const invalid = days.some((d) => !d.closed && (!d.openTime || !d.closeTime || d.closeTime <= d.openTime));

  return (
    <div className="grid gap-3">
      {days.map((d, i) => (
        <div key={d.dayOfWeek} className="grid grid-cols-[7rem_auto_1fr_1fr] items-center gap-3 text-sm">
          <span className="capitalize">{d.dayOfWeek.toLowerCase()}</span>
          <label className="flex items-center gap-2">
            <Switch checked={!d.closed} onCheckedChange={(open) => set(i, { closed: !open })} aria-label={`Open on ${d.dayOfWeek.toLowerCase()}`} />
            <span className="w-12 text-muted-foreground">{d.closed ? 'Closed' : 'Open'}</span>
          </label>
          <Input type="time" aria-label="Opens" value={d.openTime ?? ''} disabled={d.closed} onChange={(e) => set(i, { openTime: e.target.value })} />
          <Input type="time" aria-label="Closes" value={d.closeTime ?? ''} disabled={d.closed} onChange={(e) => set(i, { closeTime: e.target.value })} />
        </div>
      ))}
      {invalid && <p className="text-xs text-destructive">Each open day needs a closing time after its opening time.</p>}
      <div className="flex justify-end">
        <Button
          type="button"
          loading={save.isPending}
          disabled={invalid}
          onClick={() =>
            save.mutate(
              days.map((d) => (d.closed ? { ...d, openTime: null, closeTime: null } : d)),
              { onSuccess: () => toastSuccess('Opening hours saved') },
            )
          }
        >
          Save hours
        </Button>
      </div>
    </div>
  );
}

function SeatingStep({ vendorId, hall }: { vendorId: number; hall: StudyHallDetail }) {
  const floors = useHallFloors(vendorId, hall.id);
  const [floorNo, setFloorNo] = useState('1');
  const [floorName, setFloorName] = useState('');
  const addFloor = useHallStep(hall.id, (b: { floorNumber: number; name: string }) => hallCreateApi.addFloor(vendorId, hall.id, b), 'Could not add the floor');

  const [mode, setMode] = useState<'grid' | 'template'>('grid');
  const [block, setBlock] = useState({ name: '', floorId: '', rows: '5', cols: '10', prefix: '', daily: '', monthly: '', template: '' });
  const addBlock = useHallStep(hall.id, () =>
    hallCreateApi.addBlock(vendorId, hall.id, {
      name: block.name.trim(),
      floorId: block.floorId ? Number(block.floorId) : null,
      seatNumberPrefix: block.prefix.trim() || null,
      dailyPrice: block.daily ? Number(block.daily) : null,
      monthlyPrice: block.monthly ? Number(block.monthly) : null,
      ...(mode === 'template' ? { layoutTemplate: block.template } : { totalRows: Number(block.rows), totalColumns: Number(block.cols) }),
    }), 'Could not add the block');
  const rows = Number(block.rows);
  const cols = Number(block.cols);
  const blockInvalid =
    !block.name.trim() ||
    (mode === 'grid' ? !(rows >= 1 && rows <= 60 && cols >= 1 && cols <= 60) : !block.template.trim()) ||
    (!!block.prefix && !/^[A-Za-z0-9]{1,8}$/.test(block.prefix));

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Label>Floors</Label>
        <div className="flex flex-wrap gap-2">
          {floors.isLoading ? (
            <Skeleton className="h-7 w-40" />
          ) : floors.data?.length ? (
            floors.data.map((f) => (
              <span key={f.id} className="rounded-full border bg-muted px-3 py-1 text-xs">
                {f.name} <span className="text-muted-foreground">(#{f.floorNumber})</span>
              </span>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">No floors yet: a Ground Floor is created with the first block.</span>
          )}
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addFloor.mutate({ floorNumber: Number(floorNo), name: floorName.trim() }, { onSuccess: () => setFloorName('') });
          }}
        >
          <Field id="f-no" label="Floor number" className="w-28">
            <Input id="f-no" type="number" min={-5} max={200} value={floorNo} onChange={(e) => setFloorNo(e.target.value)} />
          </Field>
          <Field id="f-name" label="Floor name" className="min-w-48 flex-1">
            <Input id="f-name" placeholder="First Floor" maxLength={80} value={floorName} onChange={(e) => setFloorName(e.target.value)} />
          </Field>
          <Button type="submit" variant="outline" loading={addFloor.isPending} disabled={!floorName.trim() || floorNo === ''}>
            Add floor
          </Button>
        </form>
      </div>

      <div className="grid gap-2">
        <Label>Blocks and seats</Label>
        {hall.blocks?.length ? (
          <ul className="divide-y rounded-lg border text-sm">
            {hall.blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <Layers className="size-4 text-muted-foreground" aria-hidden />
                <span className="font-medium">{b.name}</span>
                <span className="text-muted-foreground">
                  {b.seatCount} seats · {b.totalRows}×{b.totalColumns}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">
                  {b.dailyPrice != null ? `${formatMoney(b.dailyPrice)}/day` : 'Hall price'}
                  {b.monthlyPrice != null ? ` · ${formatMoney(b.monthlyPrice)}/month` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No seats yet. Add at least one block before submitting.</p>
        )}
        <p className="text-xs text-muted-foreground">Total seats: {hall.totalSeats}. Fine-tune the layout (walkways, entrances, seat types) on the hall page afterwards.</p>
      </div>

      <form
        className="grid gap-4 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!blockInvalid) addBlock.mutate(undefined, { onSuccess: () => { toastSuccess(`Block “${block.name.trim()}” added`); setBlock((b) => ({ ...b, name: '', prefix: '', template: '' })); } });
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">New block</span>
          <NativeSelect aria-label="Layout input" className="w-auto" value={mode} onChange={(e) => setMode(e.target.value as 'grid' | 'template')}>
            <option value="grid">Rows × columns</option>
            <option value="template">Layout template</option>
          </NativeSelect>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="b-name" label="Block name" required className="sm:col-span-2">
            <Input id="b-name" maxLength={80} placeholder="AC Reading Hall" value={block.name} onChange={(e) => setBlock({ ...block, name: e.target.value })} />
          </Field>
          <Field id="b-floor" label="Floor">
            <NativeSelect id="b-floor" value={block.floorId} onChange={(e) => setBlock({ ...block, floorId: e.target.value })}>
              <option value="">{floors.data?.length ? 'First floor' : 'Ground Floor (new)'}</option>
              {floors.data?.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {mode === 'grid' ? (
            <>
              <Field id="b-rows" label="Rows" required hint="1–60">
                <Input id="b-rows" type="number" min={1} max={60} value={block.rows} onChange={(e) => setBlock({ ...block, rows: e.target.value })} />
              </Field>
              <Field id="b-cols" label="Seats per row" required hint="1–60">
                <Input id="b-cols" type="number" min={1} max={60} value={block.cols} onChange={(e) => setBlock({ ...block, cols: e.target.value })} />
              </Field>
            </>
          ) : (
            <Field id="b-tpl" label="Layout template" required className="sm:col-span-3" hint="One line per row: s = seat, . = empty, P:Walkway = walkway row, X:Entrance = feature. Line 1 is row A.">
              <Textarea id="b-tpl" rows={5} className="font-mono text-xs" placeholder={'s s s . s s s\nP:Walkway\ns s s . s s s'} value={block.template} onChange={(e) => setBlock({ ...block, template: e.target.value })} />
            </Field>
          )}
          <Field id="b-prefix" label="Seat prefix" hint="Optional, e.g. G → G-A1">
            <Input id="b-prefix" maxLength={8} value={block.prefix} onChange={(e) => setBlock({ ...block, prefix: e.target.value })} />
          </Field>
          <Field id="b-daily" label="Daily price (₹)" hint="Blank = hall price">
            <Input id="b-daily" type="number" step="0.01" min={0.01} value={block.daily} onChange={(e) => setBlock({ ...block, daily: e.target.value })} />
          </Field>
          <Field id="b-monthly" label="Monthly price (₹)" hint="Blank = hall price">
            <Input id="b-monthly" type="number" step="0.01" min={0.01} value={block.monthly} onChange={(e) => setBlock({ ...block, monthly: e.target.value })} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" variant="outline" loading={addBlock.isPending} disabled={blockInvalid}>
            Add block
          </Button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

export default function AddStudyHallPage() {
  const navigate = useNavigate();
  const [vendor, setVendor] = useState<VendorProfile | null>(null);
  const [hallId, setHallId] = useState<number | null>(null);
  const { data: hall } = useHall(hallId);
  const submit = useHallStep(hallId, () => hallCreateApi.submit(vendor!.vendorId, hallId!), 'Could not submit for approval');
  const hasPhotos = !!hall?.images?.length;
  const hasSeats = (hall?.totalSeats ?? 0) > 0;
  const hasHours = !!hall?.operatingHours?.some((d) => !d.closed);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow={
          <Link to="/studyhalls" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Study halls
          </Link>
        }
        title="Add study hall"
        description="Creates the hall on a vendor’s account. It starts as a draft and goes through the usual approval review."
        actions={hall && <StatusBadge status={hall.status} />}
      />

      <Step n={1} title="Vendor" description="Who owns and runs this hall." done={!!vendor && hallId != null}>
        <VendorStep vendor={vendor} onPick={setVendor} locked={hallId != null} />
      </Step>

      {vendor && (
        <Step n={2} title="Details, location and pricing" done={hallId != null}>
          <DetailsStep key={vendor.vendorId} vendorId={vendor.vendorId} hall={hall ?? null} onSaved={(h) => setHallId(h.id)} />
        </Step>
      )}

      {vendor && hall && (
        <>
          <Step n={3} title="Photos" done={hasPhotos}>
            <PhotosStep vendorId={vendor.vendorId} hall={hall} />
          </Step>
          <Step n={4} title="Floors and seating layout" description="Seats, blocks and per-block prices." done={hasSeats}>
            <SeatingStep vendorId={vendor.vendorId} hall={hall} />
          </Step>
          <Step n={5} title="Amenities and exams" done={!!hall.amenities?.length}>
            <CatalogStep vendorId={vendor.vendorId} hall={hall} />
          </Step>
          <Step n={6} title="Operating hours" done={hasHours}>
            <HoursStep vendorId={vendor.vendorId} hall={hall} />
          </Step>
          <Step n={7} title="Submit for approval" done={hall.status !== 'DRAFT'}>
            <div className="grid gap-4">
              {hall.status === 'DRAFT' ? (
                <>
                  {(!hasSeats || !hasHours) && (
                    <Callout tone="warning" title="Not ready yet">
                      {!hasSeats && 'Add at least one block of seats. '}
                      {!hasHours && 'Open the hall at least one day a week.'}
                    </Callout>
                  )}
                  <p className="text-sm text-muted-foreground">Submitting sends it to the Approvals queue, exactly like a vendor submission. It appears to students only after approval.</p>
                </>
              ) : (
                <Callout tone="success" title="Submitted">
                  The hall is in the approval queue.
                </Callout>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => navigate(`/studyhalls/${hall.id}`)}>
                  Open hall page
                </Button>
                {hall.status === 'DRAFT' && (
                  <Button
                    loading={submit.isPending}
                    disabled={!hasSeats || !hasHours}
                    onClick={() =>
                      submit.mutate(undefined, {
                        onSuccess: () => {
                          toastSuccess('Submitted for approval');
                          navigate(`/studyhalls/${hall.id}`);
                        },
                      })
                    }
                  >
                    <Send /> Submit for approval
                  </Button>
                )}
              </div>
            </div>
          </Step>
        </>
      )}
      {hallId != null && !hall && <Skeleton className="h-40 w-full" />}
    </div>
  );
}

