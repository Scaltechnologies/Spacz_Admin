import { useEffect, useState } from 'react';
import { useRefundPolicy, useSaveRefundPolicy, type RefundPolicy } from './api';
import { Callout, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label, Skeleton, Switch } from '@/components/ui/primitives';

interface Form {
  cancel: boolean;
  cancelHours: string;
  requests: boolean;
  refundHours: string;
  windowDays: string;
}

const toForm = (p: RefundPolicy): Form => ({
  cancel: p.studentCancellationEnabled,
  cancelHours: String(p.cancelMinNoticeHours),
  requests: p.refundRequestsEnabled,
  refundHours: String(p.refundMinNoticeHours),
  windowDays: p.refundRequestWindowDays === null ? '' : String(p.refundRequestWindowDays),
});

const whole = (raw: string, min: number, max: number) => (/^\d{1,4}$/.test(raw.trim()) && Number(raw) >= min && Number(raw) <= max ? Number(raw) : null);

/** The rules, or what is wrong with each field. */
export function toPolicy(f: Form): { policy: RefundPolicy } | { errors: Partial<Record<keyof Form, string>> } {
  const cancelHours = whole(f.cancelHours, 0, 2160);
  const refundHours = whole(f.refundHours, 0, 2160);
  const windowDays = f.windowDays.trim() === '' ? undefined : whole(f.windowDays, 1, 365);
  const errors: Partial<Record<keyof Form, string>> = {};
  if (cancelHours === null) errors.cancelHours = 'Whole hours from 0 to 2160';
  if (refundHours === null) errors.refundHours = 'Whole hours from 0 to 2160';
  if (windowDays === null) errors.windowDays = 'Whole days from 1 to 365, or empty for no limit';
  if (cancelHours === null || refundHours === null || windowDays === null) return { errors };
  return {
    policy: {
      studentCancellationEnabled: f.cancel,
      cancelMinNoticeHours: cancelHours,
      refundRequestsEnabled: f.requests,
      refundMinNoticeHours: refundHours,
      refundRequestWindowDays: windowDays ?? null,
    },
  };
}

/** Until when students may cancel and ask for a refund. The amount is always decided per refund. */
export function RefundRulesSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data, error, refetch } = useRefundPolicy();
  const save = useSaveRefundPolicy();
  const [form, setForm] = useState<Form | null>(null);
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    if (open && data) {
      setForm(toForm(data));
      setSubmitted(false);
    }
  }, [open, data]);

  const result = form && toPolicy(form);
  const errors = submitted && result && 'errors' in result ? result.errors : {};
  const set = (patch: Partial<Form>) => setForm((f) => f && { ...f, ...patch });

  const number = (key: 'cancelHours' | 'refundHours' | 'windowDays', label: string, hint: string, disabled: boolean) => (
    <div className="grid gap-2">
      <Label htmlFor={`p-${key}`}>{label}</Label>
      <Input
        id={`p-${key}`}
        inputMode="numeric"
        value={form?.[key] ?? ''}
        disabled={disabled}
        onChange={(e) => set({ [key]: e.target.value })}
        aria-invalid={!!errors[key]}
        placeholder={key === 'windowDays' ? 'No limit' : undefined}
      />
      <p className={errors[key] ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>{errors[key] ?? hint}</p>
    </div>
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <form
          noValidate
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            setSubmitted(true);
            if (result && 'policy' in result) save.mutate(result.policy, { onSuccess: () => onOpenChange(false) });
          }}
        >
          <SheetHeader>
            <SheetTitle>Cancellation and refund rules</SheetTitle>
            <SheetDescription>The server applies these to every student. You still decide the amount of each refund, up to what was paid.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-6">
            {error ? (
              <ErrorState error={error} onRetry={() => void refetch()} />
            ) : !form ? (
              <Skeleton className="h-60 rounded-xl" />
            ) : (
              <>
                <section className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="p-cancel">Students can cancel paid bookings</Label>
                    <Switch id="p-cancel" checked={form.cancel} onCheckedChange={(cancel) => set({ cancel })} />
                  </div>
                  {number('cancelHours', 'Cancel at least this many hours before the start date', '0 = any time before the start date. Seats held but not paid for can always be given up.', !form.cancel)}
                </section>
                <section className="space-y-4 border-t pt-6">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="p-requests">Students can ask for refunds</Label>
                    <Switch id="p-requests" checked={form.requests} onCheckedChange={(requests) => set({ requests })} />
                  </div>
                  {number('refundHours', 'Only when cancelled at least this many hours before the start date', '0 = whenever the booking was cancelled.', !form.requests)}
                  {number('windowDays', 'Ask within this many days after cancelling', 'Empty = no limit.', !form.requests)}
                </section>
                <Callout tone="info">
                  A booking already cancelled keeps the rules of that day. Pay at Hall bookings are never refunded here: students contact the hall. You can
                  still refund a booking outside these rules from its page, as a recorded exception.
                </Callout>
              </>
            )}
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!form} loading={save.isPending}>
              Save rules
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
