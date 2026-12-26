import { useEffect, useState } from 'react';
import { useDecideRefund, type Refund } from './api';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatMoney } from '@/lib/format';

export type RefundAction =
  | { kind: 'approve'; refund: Refund }
  | { kind: 'reject'; refund: Refund }
  | { kind: 'initiate'; bookingId: number; bookingReference: string; maxAmount: number; ruleMissed: string | null };

/** Amount in rupees and paise; null when it can't be sent. */
export function parseAmount(raw: string, max: number): { value: number } | { error: string } {
  const text = raw.trim();
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return { error: 'Enter an amount with at most 2 decimals' };
  const value = Number(text);
  if (value <= 0) return { error: 'Must be more than ₹0' };
  if (value > max) return { error: `At most ${formatMoney(max)}, the amount paid` };
  return { value };
}

const COPY = {
  approve: { title: 'Approve refund', confirm: 'Approve refund', textLabel: 'Internal note (optional)' },
  reject: { title: 'Reject refund request', confirm: 'Reject request', textLabel: 'Reason the student will see' },
  initiate: { title: 'Refund this booking', confirm: 'Start refund', textLabel: 'Reason' },
} as const;

/** The admin always types the amount: SPACZ decides each refund, up to what was paid. */
export function RefundActionDialog({ action, onClose, onDone }: { action: RefundAction | null; onClose: () => void; onDone?: (r: Refund) => void }) {
  const decide = useDecideRefund();
  const [shown, setShown] = useState(action);
  const [amount, setAmount] = useState('');
  const [text, setText] = useState('');
  const [exception, setException] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    if (!action) return; // keep the content while the dialog closes
    setShown(action);
    setAmount('');
    setText('');
    setException(false);
    setSubmitted(false);
  }, [action]);
  if (!shown) return null;

  const copy = COPY[shown.kind];
  const max = shown.kind === 'initiate' ? shown.maxAmount : Number(shown.refund.maxAmount);
  const reference = shown.kind === 'initiate' ? shown.bookingReference : shown.refund.bookingReference;
  const parsed = shown.kind === 'reject' ? null : parseAmount(amount, max);
  const amountError = parsed && 'error' in parsed ? parsed.error : null;
  const textError = shown.kind !== 'approve' && !text.trim() ? 'A reason is required' : null;

  const ruleMissed = shown.kind === 'initiate' ? shown.ruleMissed : null;
  const exceptionError = ruleMissed && !exception ? 'Confirm the exception to go on' : null;

  const submit = () => {
    setSubmitted(true);
    if (amountError || textError || exceptionError) return;
    const value = parsed && 'value' in parsed ? parsed.value : 0;
    const note = text.trim();
    decide.mutate(
      shown.kind === 'approve'
        ? { kind: 'approve', id: shown.refund.id, amount: value, note: note || null }
        : shown.kind === 'reject'
          ? { kind: 'reject', id: shown.refund.id, reason: note }
          : { kind: 'initiate', bookingId: shown.bookingId, amount: value, reason: note, outsideRules: exception },
      { onSuccess: (r) => onDone?.(r), onSettled: onClose },
    );
  };

  return (
    <Dialog open={!!action} onOpenChange={(o) => !o && !decide.isPending && onClose()}>
      <DialogContent className="max-w-md">
        <form
          noValidate
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>
              {shown.kind === 'reject'
                ? `Booking ${reference}. The student can’t ask again for this booking.`
                : `Booking ${reference}, paid ${formatMoney(max)}. The money goes back to the student’s original payment method.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {shown.kind !== 'reject' && (
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="r-amount">Amount to refund (₹)</Label>
                  <Button type="button" size="xs" variant="ghost" onClick={() => setAmount(String(max))}>
                    Full amount
                  </Button>
                </div>
                <Input id="r-amount" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={submitted && !!amountError} />
                {submitted && amountError && <p className="text-xs text-destructive">{amountError}</p>}
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="r-text">{copy.textLabel}</Label>
              <Textarea id="r-text" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={submitted && !!textError} />
              {submitted && textError && <p className="text-xs text-destructive">{textError}</p>}
            </div>
          </div>
          {ruleMissed && (
            <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
              <p>This booking is outside the refund rules: {ruleMissed}</p>
              <Label htmlFor="r-exception" className="items-start leading-normal">
                <input id="r-exception" type="checkbox" className="mt-0.5 size-4 accent-primary" checked={exception} onChange={(e) => setException(e.target.checked)} />
                Refund it anyway. The exception is recorded in the audit log.
              </Label>
              {submitted && exceptionError && <p className="text-xs text-destructive">{exceptionError}</p>}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={decide.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant={shown.kind === 'reject' ? 'destructive' : 'default'} loading={decide.isPending}>
              {copy.confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
