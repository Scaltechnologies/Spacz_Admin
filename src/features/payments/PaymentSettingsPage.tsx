import { useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CreditCard, Eye, EyeOff, KeyRound, Pencil, Power, ShieldCheck, Store, Webhook, Zap } from 'lucide-react';
import {
  keyIdMismatch,
  MODE_LABEL,
  modeFromSwitches,
  useGatewayConfig,
  usePaymentMode,
  useSaveGatewayConfig,
  useSetPaymentMode,
  type GatewayConfig,
  type GatewayMode,
  type PaymentMode,
} from './api';
import { PageHeader, InfoGrid, RelativeTime } from '@/components/shared/layout-bits';
import { Callout, ErrorState } from '@/components/shared/states';
import { CopyButton } from '@/components/shared/CopyButton';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label, Skeleton, Switch, Tooltip } from '@/components/ui/primitives';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { API_BASE_URL } from '@/lib/api/client';
import { cn } from '@/lib/utils';

const WEBHOOK_EVENTS = ['payment.captured', 'payment.failed', 'order.paid', 'refund.created', 'refund.processed', 'refund.failed'];

export default function PaymentSettingsPage() {
  const mode = usePaymentMode();
  const gateway = useGatewayConfig();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System"
        title="Payments"
        description="Choose how students can pay at checkout and manage the Razorpay keys used for online payments. Changes apply within about a minute, without a restart."
        actions={
          <Button variant="outline" asChild>
            <Link to="/audit-logs?action=PAYMENT_GATEWAY_CONFIG_UPDATED">
              <ShieldCheck /> Change history
            </Link>
          </Button>
        }
      />

      <CheckoutMethodsCard mode={mode.data} loading={mode.isLoading} error={mode.error} onRetry={() => void mode.refetch()} gateway={gateway.data} />

      {gateway.isLoading ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : gateway.error ? (
        <Card>
          <ErrorState error={gateway.error} onRetry={() => void gateway.refetch()} />
        </Card>
      ) : (
        <RazorpayCard config={gateway.data ?? null} onlineEnabled={mode.data !== 'PAY_AT_HALL_ONLY'} />
      )}

      <WebhookCard configured={!!gateway.data?.webhookSecretConfigured} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Checkout methods (platform PAYMENT_MODE)
// ---------------------------------------------------------------------------

function CheckoutMethodsCard({
  mode,
  loading,
  error,
  onRetry,
  gateway,
}: {
  mode: PaymentMode | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  gateway: GatewayConfig | null | undefined;
}) {
  const setMode = useSetPaymentMode();
  const [pending, setPending] = useState<PaymentMode | null>(null);

  if (error) {
    return (
      <Card>
        <ErrorState error={error} onRetry={onRetry} />
      </Card>
    );
  }

  const online = mode === 'BOTH' || mode === 'ONLINE_ONLY';
  const hall = mode === 'BOTH' || mode === 'PAY_AT_HALL_ONLY';
  const gatewayReady = !!gateway?.active;

  const request = (nextOnline: boolean, nextHall: boolean) => {
    const next = modeFromSwitches(nextOnline, nextHall);
    if (next && next !== mode) setPending(next);
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Checkout methods</CardTitle>
          <CardDescription>Turn each payment method on or off for every study hall. At least one must stay on.</CardDescription>
        </div>
        {mode && <Badge tone={mode === 'BOTH' ? 'success' : 'warning'}>{MODE_LABEL[mode]}</Badge>}
      </CardHeader>
      <CardContent className="space-y-3">
        {loading || !mode ? (
          <Skeleton className="h-36 rounded-xl" />
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <MethodRow
                icon={<CreditCard />}
                title="Pay Online"
                description="Razorpay checkout in the student app: UPI, cards and net banking. The booking is confirmed the moment payment succeeds."
                checked={online}
                lockedReason={online && !hall ? 'Turn on Pay at Hall first: at least one method must stay on.' : null}
                busy={setMode.isPending}
                onChange={(v) => request(v, hall)}
              />
              <MethodRow
                icon={<Store />}
                title="Pay at Hall"
                description="The student shows a QR code or 6-digit code at the counter; the partner confirms the cash or UPI received."
                checked={hall}
                lockedReason={hall && !online ? 'Turn on Pay Online first: at least one method must stay on.' : null}
                busy={setMode.isPending}
                onChange={(v) => request(online, v)}
              />
            </div>
            {online && !gatewayReady && (
              <Callout tone="warning" icon={<AlertTriangle className="text-amber-600" />} title="Online payment is on, but Razorpay is not active">
                Students who choose Pay Online will see “not available” unless the server has fallback keys. Activate Razorpay below, or
                switch to Pay at Hall only.
              </Callout>
            )}
            <p className="text-xs text-muted-foreground">
              Pay at Hall can also be switched off for a single partner from their page under Vendors &amp; Partners.
            </p>
          </>
        )}
      </CardContent>

      <Dialog open={pending !== null} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change checkout methods?</DialogTitle>
            <DialogDescription>
              Students will be offered <strong>{pending ? MODE_LABEL[pending] : ''}</strong>. Payments already started are not affected.
            </DialogDescription>
          </DialogHeader>
          {pending === 'ONLINE_ONLY' && (
            <Callout tone="info">New Pay at Hall orders will be refused. Open QR codes can still be confirmed by partners until they expire.</Callout>
          )}
          {pending === 'PAY_AT_HALL_ONLY' && <Callout tone="info">Students will not see Pay Online until you turn it back on.</Callout>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              loading={setMode.isPending}
              onClick={() => pending && setMode.mutate(pending, { onSettled: () => setPending(null) })}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function MethodRow({
  icon,
  title,
  description,
  checked,
  lockedReason,
  busy,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  lockedReason: string | null;
  busy: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = `method-${title.replace(/\s+/g, '-').toLowerCase()}`;
  return (
    <div className={cn('flex gap-3 rounded-xl border p-4 transition-colors', checked ? 'border-primary/40 bg-primary-soft/40' : 'bg-muted/30')}>
      <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl [&_svg]:size-5', checked ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
        {icon}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={id} className="text-sm">
            {title}
          </Label>
          <Tooltip content={lockedReason}>
            <span>
              <Switch id={id} checked={checked} disabled={busy || !!lockedReason} onCheckedChange={onChange} />
            </span>
          </Tooltip>
        </div>
        <p className="text-[13px] text-muted-foreground">{description}</p>
        <p className={cn('text-xs font-medium', checked ? 'text-success' : 'text-muted-foreground')}>{checked ? 'On' : 'Off'}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Razorpay credentials
// ---------------------------------------------------------------------------

function RazorpayCard({ config, onlineEnabled }: { config: GatewayConfig | null; onlineEnabled: boolean }) {
  const save = useSaveGatewayConfig();
  const [editing, setEditing] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState<boolean | null>(null);

  const toggleActive = (isActive: boolean) => {
    if (!config) return;
    save.mutate(
      {
        keyId: config.keyId,
        mode: config.mode,
        isActive,
        successMessage: isActive ? `Razorpay ${config.mode} keys turned on` : 'Razorpay keys turned off',
      },
      { onSettled: () => setConfirmToggle(null) },
    );
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#0C2451] text-white">
            <Zap className="size-5" />
          </div>
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Razorpay
              {config && <Badge tone={config.mode === 'LIVE' ? 'danger' : 'info'}>{config.mode === 'LIVE' ? 'Live keys' : 'Test keys'}</Badge>}
              {config ? (
                <Badge tone={config.active ? 'success' : 'neutral'}>{config.active ? 'Active' : 'Off'}</Badge>
              ) : (
                <Badge tone="warning">Not configured</Badge>
              )}
            </CardTitle>
            <CardDescription>API keys for online checkout. Secrets are encrypted on the server and never shown again after saving.</CardDescription>
          </div>
        </div>
        {config && !editing && (
          <div className="flex items-center gap-3">
            <Label htmlFor="rzp-active" className="text-[13px] text-muted-foreground">
              <Power className="size-3.5" /> {config.active ? 'On' : 'Off'}
            </Label>
            <Switch id="rzp-active" checked={config.active} disabled={save.isPending} onCheckedChange={(v) => setConfirmToggle(v)} />
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {editing || !config ? (
          <GatewayForm
            config={config}
            saving={save.isPending}
            onCancel={config ? () => setEditing(false) : undefined}
            onSave={(values) => save.mutate(values, { onSuccess: () => setEditing(false) })}
          />
        ) : (
          <>
            <InfoGrid
              columns={3}
              items={[
                { label: 'Key ID', value: config.keyId, copy: config.keyId, mono: true },
                { label: 'Key secret', value: config.keySecretMasked ?? 'Saved', mono: true },
                {
                  label: 'Webhook secret',
                  value: config.webhookSecretConfigured ? (config.webhookSecretMasked ?? 'Saved') : <span className="text-amber-700 dark:text-amber-300">Not set</span>,
                  mono: config.webhookSecretConfigured,
                },
                { label: 'Mode', value: config.mode === 'LIVE' ? 'Live: real money' : 'Test: no real money' },
                { label: 'Last updated', value: <RelativeTime value={config.updatedAt} /> },
                { label: 'Updated by', value: config.updatedBy ? `Admin #${config.updatedBy}` : null },
              ]}
            />
            {!config.active && onlineEnabled && (
              <Callout tone="warning" icon={<AlertTriangle className="text-amber-600" />} title="Keys are off">
                While off, the server uses its own environment keys if it has any; otherwise online payments are refused. To stop online payments
                for certain, turn off Pay Online in Checkout methods above.
              </Callout>
            )}
            {config.mode === 'LIVE' && config.active && (
              <Callout tone="success" icon={<ShieldCheck className="text-success" />} title="Live payments are on">
                Students are charged real money. Payments that fail verification are refunded automatically.
              </Callout>
            )}
          </>
        )}
      </CardContent>

      {config && !editing && (
        <CardFooter className="justify-end">
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Update keys
          </Button>
        </CardFooter>
      )}

      <Dialog open={confirmToggle !== null} onOpenChange={(o) => !o && setConfirmToggle(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmToggle ? `Turn on Razorpay ${config?.mode.toLowerCase()} keys?` : 'Turn off Razorpay keys?'}</DialogTitle>
            <DialogDescription>
              {confirmToggle
                ? config?.mode === 'LIVE'
                  ? 'Students will pay real money through these live keys.'
                  : 'Online checkout will use these test keys: no real money is charged.'
                : 'New online payments will stop using these keys within a minute. Payments already in progress still complete or are refunded.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmToggle(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmToggle ? 'default' : 'destructive'}
              loading={save.isPending}
              onClick={() => confirmToggle !== null && toggleActive(confirmToggle)}
            >
              {confirmToggle ? 'Turn on' : 'Turn off'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function GatewayForm({
  config,
  saving,
  onSave,
  onCancel,
}: {
  config: GatewayConfig | null;
  saving: boolean;
  onSave: (v: { keyId: string; keySecret: string; webhookSecret: string; mode: GatewayMode; isActive: boolean }) => void;
  onCancel?: () => void;
}) {
  const [keyId, setKeyId] = useState(config?.keyId ?? '');
  const [keySecret, setKeySecret] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [mode, setMode] = useState<GatewayMode>(config?.mode ?? 'TEST');
  const [isActive, setIsActive] = useState(config?.active ?? true);
  const [confirmLive, setConfirmLive] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mismatch = keyIdMismatch(keyId, mode);
  const goingLive = mode === 'LIVE' && isActive && (config?.mode !== 'LIVE' || !config?.active);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!keyId.trim()) e.keyId = 'Key ID is required.';
    if (!config && !keySecret.trim()) e.keySecret = 'Key secret is required the first time.';
    if (keyId.trim() !== (config?.keyId ?? '') && config && !keySecret.trim()) e.keySecret = 'Enter the secret that belongs to the new key ID.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    if (goingLive) return setConfirmLive(true);
    onSave({ keyId: keyId.trim(), keySecret, webhookSecret, mode, isActive });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {!config && (
        <Callout tone="info" icon={<KeyRound className="text-info" />} title="Set up Razorpay">
          In the Razorpay Dashboard open Settings → API Keys, generate keys, and paste them here. Start with Test keys; switch to Live after KYC.
        </Callout>
      )}

      <fieldset className="space-y-2">
        <legend className="text-[13px] font-medium">Mode</legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {(['TEST', 'LIVE'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                'cursor-pointer rounded-xl border p-3 text-left transition-colors',
                mode === m ? (m === 'LIVE' ? 'border-destructive/50 bg-destructive/5' : 'border-primary/50 bg-primary-soft/50') : 'hover:bg-muted/50',
              )}
            >
              <div className="text-sm font-medium">{m === 'TEST' ? 'Test' : 'Live'}</div>
              <div className="text-xs text-muted-foreground">{m === 'TEST' ? 'rzp_test_… keys. No real money moves.' : 'rzp_live_… keys. Students are charged real money.'}</div>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 md:grid-cols-2">
        <Field id="rzp-key-id" label="Key ID" error={errors.keyId} hint={mismatch}>
          <Input
            id="rzp-key-id"
            value={keyId}
            onChange={(e) => setKeyId(e.target.value)}
            placeholder={mode === 'LIVE' ? 'rzp_live_…' : 'rzp_test_…'}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            aria-invalid={!!errors.keyId}
          />
        </Field>
        <Field id="rzp-key-secret" label="Key secret" error={errors.keySecret} hint={config ? `Leave blank to keep ${config.keySecretMasked ?? 'the saved secret'}.` : null}>
          <SecretInput id="rzp-key-secret" value={keySecret} onChange={setKeySecret} placeholder={config ? 'Unchanged' : 'Paste the key secret'} invalid={!!errors.keySecret} />
        </Field>
        <Field
          id="rzp-webhook-secret"
          label="Webhook secret"
          hint={config?.webhookSecretConfigured ? 'Leave blank to keep the saved secret.' : 'The same secret you enter when adding the webhook in Razorpay.'}
        >
          <SecretInput id="rzp-webhook-secret" value={webhookSecret} onChange={setWebhookSecret} placeholder={config?.webhookSecretConfigured ? 'Unchanged' : 'Paste the webhook secret'} />
        </Field>
        <div className="flex items-end">
          <div className="flex w-full items-center justify-between gap-3 rounded-xl border p-3">
            <div>
              <Label htmlFor="rzp-form-active">Active</Label>
              <p className="mt-1 text-xs text-muted-foreground">Use these keys for online checkout.</p>
            </div>
            <Switch id="rzp-form-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
        </div>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={saving}>
          <KeyRound /> {config ? 'Save keys' : 'Save and connect'}
        </Button>
      </div>

      <Dialog open={confirmLive} onOpenChange={setConfirmLive}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Switch to live payments?</DialogTitle>
            <DialogDescription>
              Students will be charged real money through these keys. Make sure the live webhook is added in Razorpay with the same webhook secret.
              Open test-mode orders will expire; that is expected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmLive(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={saving}
              onClick={() => {
                setConfirmLive(false);
                onSave({ keyId: keyId.trim(), keySecret, webhookSecret, mode, isActive });
              }}
            >
              Go live
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string | null; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function SecretInput({ id, value, onChange, placeholder, invalid }: { id: string; value: string; onChange: (v: string) => void; placeholder: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="new-password"
        spellCheck={false}
        className="pr-10 font-mono"
        aria-invalid={invalid}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide secret' : 'Show secret'}
        aria-pressed={show}
        className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Webhook setup help
// ---------------------------------------------------------------------------

function WebhookCard({ configured }: { configured: boolean }) {
  const url = `${API_BASE_URL}/api/payments/webhook`;
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Webhook className="size-5" />
          </div>
          <div>
            <CardTitle className="flex items-center gap-2">
              Razorpay webhook {configured ? <Badge tone="success">Secret saved</Badge> : <Badge tone="warning">Secret missing</Badge>}
            </CardTitle>
            <CardDescription>Lets Razorpay tell SPACZ about payments the app could not report, for example when a student closes the app mid-payment.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>In the Razorpay Dashboard open Settings → Webhooks → Add new webhook.</li>
          <li className="space-y-1">
            <span>Webhook URL:</span>
            <span className="flex items-center gap-1 font-mono text-[13px] text-foreground">
              {url} <CopyButton value={url} label="Copy webhook URL" />
            </span>
          </li>
          <li>Set a strong secret, and paste the same value into Webhook secret above.</li>
          <li>
            Select the events{' '}
            {WEBHOOK_EVENTS.map((e) => (
              <code key={e} className="mx-0.5 rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">
                {e}
              </code>
            ))}
            .
          </li>
          <li>Repeat for Live mode with the live webhook secret when you go live.</li>
        </ol>
      </CardContent>
    </Card>
  );
}
