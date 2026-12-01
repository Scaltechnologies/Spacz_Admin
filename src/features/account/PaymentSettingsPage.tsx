import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, CheckCircle2, CreditCard, KeyRound, Link2, ShieldCheck, Store, Webhook } from 'lucide-react';
import { useGatewayConfig, usePaymentMode, useSaveGatewayConfig, useSetPaymentMode } from '@/features/payments/api';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { CopyButton } from '@/components/shared/CopyButton';
import { Callout, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label, Skeleton, Switch } from '@/components/ui/primitives';
import { API_BASE_URL } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentMode } from '@/lib/api/types';

const MODES: { value: PaymentMode; title: string; body: string; icon: React.ReactNode }[] = [
  { value: 'BOTH', title: 'Online and Pay at Hall', body: 'Students choose at checkout. Recommended once Razorpay is live.', icon: <CheckCircle2 /> },
  { value: 'ONLINE_ONLY', title: 'Online only', body: 'Razorpay (UPI, cards, netbanking). Needs active Razorpay keys.', icon: <CreditCard /> },
  { value: 'PAY_AT_HALL_ONLY', title: 'Pay at Hall only', body: 'Students pay at the counter; the partner confirms. Use until live keys are ready.', icon: <Store /> },
];

function PaymentModeCard({ gatewayActive }: { gatewayActive: boolean | null }) {
  const { data, isLoading, error, refetch } = usePaymentMode();
  const save = useSetPaymentMode();
  const [pending, setPending] = useState<PaymentMode | null>(null);
  const current = data?.paymentMode;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Payment mode</CardTitle>
          <CardDescription>Which payment methods checkout accepts, platform-wide. Applied within about a minute.</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-24 rounded-xl" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : (
          <div role="radiogroup" aria-label="Payment mode" className="grid gap-3 md:grid-cols-3">
            {MODES.map((m) => {
              const active = current === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={save.isPending}
                  onClick={() => !active && setPending(m.value)}
                  className={cn(
                    'flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-primary/30 focus-visible:outline-none',
                    active ? 'border-primary bg-primary-soft/60 ring-1 ring-primary' : 'hover:bg-muted/60',
                  )}
                >
                  <span className={cn('[&_svg]:size-5', active ? 'text-primary' : 'text-muted-foreground')}>{m.icon}</span>
                  <span className="text-sm font-medium">
                    {m.title} {active && <Badge tone="primary">Current</Badge>}
                  </span>
                  <span className="text-xs text-muted-foreground">{m.body}</span>
                </button>
              );
            })}
          </div>
        )}
        {current && current !== 'PAY_AT_HALL_ONLY' && gatewayActive === false && (
          <Callout tone="warning" icon={<AlertTriangle className="text-amber-600" />} className="mt-4" title="Online payments will fail">
            Razorpay is not active below, so students choosing Online will see an error. Activate Razorpay or switch to Pay at Hall only.
          </Callout>
        )}
      </CardContent>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title={`Switch to “${MODES.find((m) => m.value === pending)?.title}”?`}
        description="This changes checkout for every student. Bookings already being paid are not affected."
        confirmLabel="Switch"
        pending={save.isPending}
        onConfirm={() => pending && save.mutate(pending, { onSettled: () => setPending(null) })}
      />
    </Card>
  );
}

const gatewaySchema = z.object({
  keyId: z.string().trim().min(1, 'Key ID is required').max(100).regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, 'Razorpay key IDs look like rzp_test_… or rzp_live_…'),
  keySecret: z.string().trim().max(200),
  webhookSecret: z.string().trim().max(200),
  mode: z.enum(['TEST', 'LIVE']),
  isActive: z.boolean(),
});
type GatewayValues = z.infer<typeof gatewaySchema>;

function RazorpayCard() {
  const { data: cfg, isLoading, error, refetch } = useGatewayConfig('razorpay');
  const save = useSaveGatewayConfig('razorpay');
  const firstTime = cfg === null;
  const form = useForm<GatewayValues>({
    resolver: zodResolver(gatewaySchema),
    defaultValues: { keyId: '', keySecret: '', webhookSecret: '', mode: 'TEST', isActive: false },
  });
  useEffect(() => {
    if (cfg !== undefined) {
      form.reset({ keyId: cfg?.keyId ?? '', keySecret: '', webhookSecret: '', mode: cfg?.mode === 'LIVE' ? 'LIVE' : 'TEST', isActive: cfg?.active ?? false });
    }
  }, [cfg, form]);
  const { errors, isDirty } = form.formState;
  const keyId = form.watch('keyId');
  const mode = form.watch('mode');
  const mismatch = (mode === 'LIVE' && keyId.startsWith('rzp_test_')) || (mode === 'TEST' && keyId.startsWith('rzp_live_'));
  const webhookUrl = `${API_BASE_URL}/api/payments/webhook`;

  const submit = form.handleSubmit((v) => {
    if (firstTime && !v.keySecret) {
      form.setError('keySecret', { message: 'The key secret is required the first time.' });
      return;
    }
    save.mutate(
      { keyId: v.keyId.trim(), keySecret: v.keySecret || undefined, webhookSecret: v.webhookSecret || undefined, mode: v.mode, isActive: v.isActive },
      {
        onError: (e) => {
          if (isApiError(e) && e.code === 'GATEWAY_SECRET_REQUIRED') return form.setError('keySecret', { message: e.message });
          if (isApiError(e) && e.fieldErrors.length) {
            for (const fe of e.fieldErrors) form.setError(fe.field as keyof GatewayValues, { message: fe.message });
            return;
          }
          toastError(e, 'Could not save Razorpay settings');
        },
      },
    );
  });

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-muted-foreground" aria-hidden /> Razorpay
              {cfg && (cfg.active ? <Badge tone="success">Active · {cfg.mode}</Badge> : <Badge tone="neutral">Inactive</Badge>)}
              {firstTime && <Badge tone="warning">Not configured</Badge>}
            </CardTitle>
            <CardDescription>Secrets are encrypted at rest and never shown again. Leave a secret blank to keep the saved one.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {isLoading ? (
            <Skeleton className="h-48 rounded-xl" />
          ) : error ? (
            <ErrorState compact error={error} onRetry={() => void refetch()} />
          ) : (
            <>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="rz-key">
                    Key ID <span className="text-destructive">*</span>
                  </Label>
                  <Input id="rz-key" className="font-mono" autoComplete="off" placeholder="rzp_test_XXXXXXXXXXXX" aria-invalid={!!errors.keyId} {...form.register('keyId')} />
                  {errors.keyId && <p className="text-xs text-destructive">{errors.keyId.message}</p>}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="rz-mode">Mode</Label>
                  <div id="rz-mode" role="radiogroup" className="inline-flex w-fit rounded-xl border p-1">
                    {(['TEST', 'LIVE'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={mode === m}
                        onClick={() => form.setValue('mode', m, { shouldDirty: true })}
                        className={cn('cursor-pointer rounded-lg px-4 py-1.5 text-sm', mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
                      >
                        {m === 'TEST' ? 'Test' : 'Live'}
                      </button>
                    ))}
                  </div>
                  {mismatch && <p className="text-xs text-amber-700 dark:text-amber-300">The key ID doesn’t match the {mode.toLowerCase()} mode.</p>}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="rz-secret">Key secret {firstTime && <span className="text-destructive">*</span>}</Label>
                  <Input
                    id="rz-secret"
                    type="password"
                    autoComplete="new-password"
                    className="font-mono"
                    placeholder={cfg?.keySecretMasked ? `Saved: ${cfg.keySecretMasked}` : 'Paste the key secret'}
                    aria-invalid={!!errors.keySecret}
                    {...form.register('keySecret')}
                  />
                  {errors.keySecret && <p className="text-xs text-destructive">{errors.keySecret.message}</p>}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="rz-webhook">Webhook secret</Label>
                  <Input
                    id="rz-webhook"
                    type="password"
                    autoComplete="new-password"
                    className="font-mono"
                    placeholder={cfg?.webhookSecretConfigured ? `Saved: ${cfg.webhookSecretMasked ?? '••••'}` : 'Same value as in the Razorpay webhook'}
                    {...form.register('webhookSecret')}
                  />
                </div>
              </div>
              <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
                <span>
                  <span className="block text-sm font-medium">Active</span>
                  <span className="block text-xs text-muted-foreground">Inactive credentials are kept but not used; online payments then fail with “gateway not configured”.</span>
                </span>
                <Switch checked={form.watch('isActive')} onCheckedChange={(v) => form.setValue('isActive', v, { shouldDirty: true })} />
              </label>
              <div className="rounded-xl border bg-muted/30 p-4 text-sm">
                <div className="mb-1 flex items-center gap-2 font-medium">
                  <Webhook className="size-4 text-muted-foreground" aria-hidden /> Razorpay webhook
                </div>
                <p className="text-muted-foreground">
                  In Razorpay → Webhooks, add this URL with the events <code>payment.captured</code>, <code>payment.failed</code> and <code>order.paid</code>, and the same secret as above.
                </p>
                <div className="mt-2 inline-flex items-center gap-1 rounded-lg border bg-card px-2 py-1 font-mono text-xs">
                  <Link2 className="size-3.5 text-muted-foreground" aria-hidden />
                  {webhookUrl} <CopyButton value={webhookUrl} label="Copy webhook URL" />
                </div>
              </div>
              {cfg?.updatedAt && (
                <p className="text-xs text-muted-foreground">
                  Last changed {formatDateTime(cfg.updatedAt)}
                  {cfg.updatedBy ? ` by admin #${cfg.updatedBy}` : ''}. Changes apply within 60 seconds.
                </p>
              )}
            </>
          )}
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button type="button" variant="outline" disabled={!isDirty || save.isPending} onClick={() => form.reset()}>
            Discard
          </Button>
          <Button type="submit" loading={save.isPending} disabled={isLoading || !!error}>
            <ShieldCheck /> Save Razorpay settings
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export default function PaymentSettingsPage() {
  const gateway = useGatewayConfig('razorpay');
  const active = gateway.data === undefined ? null : !!gateway.data?.active;
  return (
    <div className="space-y-6">
      <PaymentModeCard gatewayActive={active} />
      <RazorpayCard />
      <Callout tone="info" title="Pay at Hall per partner">
        Pay at Hall can be switched off for an individual partner on their page (Vendors → partner → Overview).
      </Callout>
    </div>
  );
}
