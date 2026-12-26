import { useEffect, useState, type ReactNode } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, X } from 'lucide-react';
import { useSaveCoupon, type Coupon } from './api';
import { couponSchema, couponToForm, emptyCoupon, formToInput, type CouponValues } from './form';
import { useHalls } from '@/features/studyhalls/api';
import { SearchInput, Segmented } from '@/components/data-table/toolbar';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label, NativeSelect, Skeleton, Switch } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { useDebounce } from '@/hooks';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { cn } from '@/lib/utils';

function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {(error || hint) && <p className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>{error ?? hint}</p>}
    </div>
  );
}

function HallPicker({ value, onChange, error }: { value: CouponValues['halls']; onChange: (v: CouponValues['halls']) => void; error?: string }) {
  const [text, setText] = useState('');
  const search = useDebounce(text.trim(), 300);
  const { data, isFetching, error: loadError } = useHalls({ search: search || undefined, page: 0, size: 8 });
  const chosen = new Set(value.map((h) => h.id));
  const results = (data?.content ?? []).filter((h) => !chosen.has(h.id));
  return (
    <div className="space-y-3 rounded-xl border p-3">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Chosen study halls">
          {value.map((h) => (
            <li key={h.id} className="inline-flex items-center gap-1 rounded-lg bg-primary-soft py-1 pr-1 pl-2.5 text-[13px] font-medium text-primary">
              {h.name}
              <button
                type="button"
                aria-label={`Remove ${h.name}`}
                onClick={() => onChange(value.filter((x) => x.id !== h.id))}
                className="flex size-6 cursor-pointer items-center justify-center rounded-md hover:bg-primary/10"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <SearchInput value={text} onChange={setText} placeholder="Search study halls…" className="sm:w-full" />
      <ul className="max-h-52 divide-y overflow-y-auto rounded-lg border">
        {loadError ? (
          <li className="p-3 text-sm text-destructive">Couldn’t load the study halls.</li>
        ) : !data ? (
          <li className="p-3">
            <Skeleton className="h-8" />
          </li>
        ) : !results.length ? (
          <li className="p-3 text-sm text-muted-foreground">No other study hall matches.</li>
        ) : (
          results.map((h) => (
            <li key={h.id} className={cn(isFetching && 'opacity-70')}>
              <button
                type="button"
                onClick={() => onChange([...value, { id: h.id, name: h.name }])}
                className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <Plus className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{h.name}</span>
                <span className="text-xs text-muted-foreground">{h.city}</span>
              </button>
            </li>
          ))
        )}
      </ul>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function CouponForm({ coupon, open, onOpenChange }: { coupon: Coupon | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveCoupon();
  const form = useForm<CouponValues>({ resolver: zodResolver(couponSchema), defaultValues: emptyCoupon() });
  useEffect(() => {
    if (open) form.reset(coupon ? couponToForm(coupon) : emptyCoupon());
  }, [open, coupon, form]);
  const { errors } = form.formState;
  const type = form.watch('discountType');
  const scope = form.watch('scope');
  /** The code is printed on bookings that used it, so the server locks it after the first use. */
  const codeLocked = !!coupon && coupon.redeemedCount + coupon.reservedCount > 0;

  const submit = form.handleSubmit((v) => {
    save.mutate(
      { id: coupon?.id, body: formToInput(v) },
      {
        onSuccess: () => onOpenChange(false),
        onError: (e) => {
          if (isApiError(e) && ['COUPON_CODE_EXISTS', 'COUPON_CODE_LOCKED'].includes(e.code)) {
            form.setError('code', { message: e.message }, { shouldFocus: true });
            return;
          }
          if (isApiError(e) && e.fieldErrors.length) {
            const known = e.fieldErrors.filter((f) => f.field in v);
            for (const f of known) form.setError(f.field as FieldPath<CouponValues>, { message: f.message });
            if (known.length) return;
          }
          toastError(e, 'Could not save the coupon');
        },
      },
    );
  });

  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <form onSubmit={submit} noValidate className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{coupon ? `Edit ${coupon.code}` : 'New coupon'}</SheetTitle>
            <SheetDescription>
              {coupon ? 'Changes apply to new bookings. Bookings that already used it keep their discount.' : 'Students enter the code, or pick it from the list, when they book.'}
            </SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            <Field id="c-code" label="Code" required error={errors.code?.message} hint={codeLocked ? 'Already used, so the code can’t change.' : 'Letters, digits, ‘_’ and ‘-’. Saved in upper case.'}>
              <Input id="c-code" className="font-mono uppercase" placeholder="EXAM20" readOnly={codeLocked} aria-invalid={!!errors.code} {...form.register('code')} />
            </Field>
            <Field id="c-title" label="Title" required error={errors.title?.message}>
              <Input id="c-title" placeholder="20% off for exam season" aria-invalid={!!errors.title} {...form.register('title')} />
            </Field>
            <Field id="c-desc" label="Description" error={errors.description?.message}>
              <Textarea id="c-desc" rows={3} maxLength={1000} {...form.register('description')} />
            </Field>

            <div className="grid gap-5 sm:grid-cols-2">
              <Field id="c-type" label="Discount type" required>
                <NativeSelect id="c-type" {...form.register('discountType')}>
                  <option value="PERCENTAGE">Percentage</option>
                  <option value="FIXED">Fixed amount</option>
                </NativeSelect>
              </Field>
              <Field id="c-value" label={type === 'PERCENTAGE' ? 'Discount (%)' : 'Discount (₹)'} required error={errors.discountValue?.message}>
                <Input id="c-value" inputMode="decimal" aria-invalid={!!errors.discountValue} {...form.register('discountValue')} />
              </Field>
              {type === 'PERCENTAGE' && (
                <Field id="c-max" label="Maximum discount (₹)" error={errors.maxDiscount?.message} hint="Empty: no cap">
                  <Input id="c-max" inputMode="decimal" aria-invalid={!!errors.maxDiscount} {...form.register('maxDiscount')} />
                </Field>
              )}
              <Field id="c-min" label="Minimum booking amount (₹)" error={errors.minBookingAmount?.message} hint="Price before any discount. Empty: none">
                <Input id="c-min" inputMode="decimal" aria-invalid={!!errors.minBookingAmount} {...form.register('minBookingAmount')} />
              </Field>
              <Field id="c-start" label="Starts (IST)" required error={errors.startsAt?.message}>
                <Input id="c-start" type="datetime-local" aria-invalid={!!errors.startsAt} {...form.register('startsAt')} />
              </Field>
              <Field id="c-end" label="Expires (IST)" required error={errors.expiresAt?.message}>
                <Input id="c-end" type="datetime-local" aria-invalid={!!errors.expiresAt} {...form.register('expiresAt')} />
              </Field>
              <Field id="c-total" label="Total uses" error={errors.totalUsageLimit?.message} hint="Empty: unlimited">
                <Input id="c-total" inputMode="numeric" aria-invalid={!!errors.totalUsageLimit} {...form.register('totalUsageLimit')} />
              </Field>
              <Field id="c-user" label="Uses per student" error={errors.perUserLimit?.message} hint="Empty: unlimited">
                <Input id="c-user" inputMode="numeric" aria-invalid={!!errors.perUserLimit} {...form.register('perUserLimit')} />
              </Field>
              <Field id="c-plan" label="Booking type">
                <NativeSelect id="c-plan" {...form.register('applicablePlan')}>
                  <option value="">Daily and monthly</option>
                  <option value="DAILY">Daily only</option>
                  <option value="MONTHLY">Monthly only</option>
                </NativeSelect>
              </Field>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-medium">Study halls</div>
              <Segmented
                label="Study halls"
                value={scope}
                onChange={(v) => form.setValue('scope', v, { shouldValidate: form.formState.isSubmitted })}
                options={[
                  { value: 'ALL', label: 'All halls' },
                  { value: 'SELECTED', label: 'Chosen halls' },
                ]}
              />
              {scope === 'SELECTED' && (
                <HallPicker
                  value={form.watch('halls')}
                  onChange={(v) => form.setValue('halls', v, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })}
                  error={errors.halls?.message}
                />
              )}
            </div>

            <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <span>
                <span className="block text-sm font-medium">Active</span>
                <span className="block text-xs text-muted-foreground">Inactive coupons can’t be applied, even inside their dates.</span>
              </span>
              <Switch checked={form.watch('active')} onCheckedChange={(v) => form.setValue('active', v, { shouldDirty: true })} />
            </label>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {coupon ? 'Save changes' : 'Create coupon'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
