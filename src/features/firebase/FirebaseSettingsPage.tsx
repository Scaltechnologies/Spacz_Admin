import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BellRing, ClipboardPaste, FileJson, Flame, KeyRound, RefreshCw, ShieldCheck, Smartphone, Trash2, TriangleAlert, Upload } from 'lucide-react';
import {
  appIdPlatformMismatch,
  parseFirebaseSnippet,
  parseServiceAccount,
  PROJECT_ID_PATTERN,
  useFirebaseClientConfig,
  useFirebaseConfig,
  useRemoveFirebaseKey,
  useSaveFirebaseConfig,
  type FirebaseClientFields,
  type FirebaseConfig,
  type ServiceAccountPreview,
} from './api';
import { usePushStatus } from '@/features/notifications/api';
import { PageHeader, RelativeTime } from '@/components/shared/layout-bits';
import { Callout, ErrorState } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Textarea } from '@/components/ui/input';
import { Label, Skeleton, Switch } from '@/components/ui/primitives';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const EMPTY_CLIENT: FirebaseClientFields = {
  webApiKey: '',
  authDomain: '',
  storageBucket: '',
  messagingSenderId: '',
  webAppId: '',
  androidAppId: '',
  iosAppId: '',
  webVapidKey: '',
};

export default function FirebaseSettingsPage() {
  const config = useFirebaseConfig();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System"
        title="Firebase"
        description="Phone OTP for Forgot PIN and OTP login, and push notifications for the student and partner apps. Changes apply within about a minute, without a restart."
        actions={
          <Button variant="outline" asChild>
            <Link to="/audit-logs?action=FIREBASE_CONFIG_UPDATED">
              <ShieldCheck /> Change history
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <PhoneOtpStatusCard config={config.data} />
        <PushStatusCard config={config.data} />
      </div>

      {config.isLoading ? (
        <Skeleton className="h-[32rem] rounded-2xl" />
      ) : config.error ? (
        <Card>
          <ErrorState error={config.error} onRetry={() => void config.refetch()} />
        </Card>
      ) : config.data ? (
        <>
          {config.data.warnings.map((w) => (
            <Callout key={w} tone="warning" icon={<TriangleAlert className="text-amber-600" />}>
              {w}
            </Callout>
          ))}
          {/* Remount the form when the server copy changes, so it always starts from the saved values. */}
          <SettingsForm key={config.data.updatedAt ?? 'new'} config={config.data} />
        </>
      ) : null}

      <SetupGuideCard />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live status (what the services actually use)
// ---------------------------------------------------------------------------

function StatusShell({
  icon,
  title,
  badge,
  onRefresh,
  refreshing,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  badge: React.ReactNode;
  onRefresh: () => void;
  refreshing: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>
          <div>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {title} {badge}
            </CardTitle>
            <CardDescription>What the servers are using right now.</CardDescription>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onRefresh} aria-label={`Refresh ${title.toLowerCase()} status`} disabled={refreshing}>
          <RefreshCw className={cn(refreshing && 'animate-spin')} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">{children}</CardContent>
    </Card>
  );
}

function PhoneOtpStatusCard({ config }: { config: FirebaseConfig | undefined }) {
  const status = useFirebaseClientConfig();
  const live = status.data?.phoneAuthEnabled ?? false;
  const pending = !!config?.configured && config.phoneAuthEnabled && !live;
  return (
    <StatusShell
      icon={<Smartphone />}
      title="Phone OTP"
      badge={status.isLoading ? null : <Badge tone={live ? 'success' : pending ? 'info' : 'neutral'}>{live ? 'Available' : pending ? 'Applying…' : 'Off'}</Badge>}
      onRefresh={() => void status.refetch()}
      refreshing={status.isFetching}
    >
      {status.error ? (
        <p className="text-destructive">Could not reach the login service.</p>
      ) : live ? (
        <p>
          Students and partners can use <strong className="text-foreground">Forgot PIN</strong> and OTP login. Tokens are checked against project{' '}
          <span className="font-mono text-foreground">{status.data?.projectId}</span>.
        </p>
      ) : pending ? (
        <p>Saved. The login service picks it up within a minute.</p>
      ) : (
        <p>Forgot PIN and OTP login are unavailable: the apps show “try again later”. Save a project ID below with Phone OTP on.</p>
      )}
    </StatusShell>
  );
}

function PushStatusCard({ config }: { config: FirebaseConfig | undefined }) {
  const status = usePushStatus();
  const live = status.data?.provider === 'FCM';
  const pending = !!config?.serviceAccountConfigured && config.pushEnabled && !live;
  const devices = status.data?.devices ?? {};
  return (
    <StatusShell
      icon={<BellRing />}
      title="Push notifications"
      badge={status.isLoading ? null : <Badge tone={live ? 'success' : pending ? 'info' : 'neutral'}>{live ? 'Live' : pending ? 'Applying…' : 'Off'}</Badge>}
      onRefresh={() => void status.refetch()}
      refreshing={status.isFetching}
    >
      {status.error ? (
        <p className="text-destructive">Could not reach the notification service.</p>
      ) : live ? (
        <p>
          Sent through FCM, project <span className="font-mono text-foreground">{status.data?.projectId ?? '—'}</span>
          {status.data?.credentialsSource === 'ENVIRONMENT' && ' (key from the server environment: upload it here to manage it from the panel)'}.
        </p>
      ) : pending ? (
        <p>Saved. The notification service picks it up within a minute.</p>
      ) : (
        <p>Notifications reach the in-app inbox only. Upload the service-account key below with Push on.</p>
      )}
      {Object.keys(devices).length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {Object.entries(devices).map(([role, count]) => (
            <Badge key={role} tone="neutral">
              {role}: {count} device{count === 1 ? '' : 's'}
            </Badge>
          ))}
        </div>
      )}
    </StatusShell>
  );
}

// ---------------------------------------------------------------------------
// Settings form
// ---------------------------------------------------------------------------

function SettingsForm({ config }: { config: FirebaseConfig }) {
  const save = useSaveFirebaseConfig();
  const removeKey = useRemoveFirebaseKey();

  const initialClient: FirebaseClientFields = useMemo(
    () => ({
      webApiKey: config.webApiKey ?? '',
      authDomain: config.authDomain ?? '',
      storageBucket: config.storageBucket ?? '',
      messagingSenderId: config.messagingSenderId ?? '',
      webAppId: config.webAppId ?? '',
      androidAppId: config.androidAppId ?? '',
      iosAppId: config.iosAppId ?? '',
      webVapidKey: config.webVapidKey ?? '',
    }),
    [config],
  );

  const [projectId, setProjectId] = useState(config.projectId ?? '');
  const [phoneAuthEnabled, setPhoneAuthEnabled] = useState(config.configured ? config.phoneAuthEnabled : true);
  const [pushEnabled, setPushEnabled] = useState(config.configured ? config.pushEnabled : true);
  const [client, setClient] = useState<FirebaseClientFields>(config.configured ? initialClient : EMPTY_CLIENT);
  const [keyJson, setKeyJson] = useState('');
  const [keyPreview, setKeyPreview] = useState<ServiceAccountPreview | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [snippet, setSnippet] = useState('');
  const [showSnippet, setShowSnippet] = useState(false);
  const [confirm, setConfirm] = useState<'phone-off' | 'push-off' | 'remove-key' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const dirty =
    projectId.trim() !== (config.projectId ?? '') ||
    phoneAuthEnabled !== config.phoneAuthEnabled ||
    pushEnabled !== config.pushEnabled ||
    keyJson.trim() !== '' ||
    (Object.keys(client) as (keyof FirebaseClientFields)[]).some((k) => client[k].trim() !== initialClient[k]);

  const setField = (k: keyof FirebaseClientFields) => (v: string) => setClient((c) => ({ ...c, [k]: v }));

  const onKeyText = (text: string) => {
    setKeyJson(text);
    if (!text.trim()) {
      setKeyPreview(null);
      setKeyError(null);
      return;
    }
    const parsed = parseServiceAccount(text);
    if (parsed.ok) {
      setKeyPreview(parsed.key);
      setKeyError(null);
      if (!projectId.trim()) setProjectId(parsed.key.projectId);
    } else {
      setKeyPreview(null);
      setKeyError(parsed.error);
    }
  };

  const applySnippet = () => {
    const found = parseFirebaseSnippet(snippet);
    const { projectId: p, ...rest } = found;
    if (Object.keys(found).length === 0) {
      setErrors((e) => ({ ...e, snippet: 'No Firebase values found. Paste the firebaseConfig block from the Firebase console.' }));
      return;
    }
    setClient((c) => ({ ...c, ...rest }));
    if (p && !projectId.trim()) setProjectId(p);
    setErrors(({ snippet: _, ...e }) => e);
    setSnippet('');
    setShowSnippet(false);
  };

  const keyProject = keyPreview?.projectId ?? null;
  const projectMismatch = keyProject && projectId.trim() && keyProject !== projectId.trim() ? keyProject : null;

  const validate = () => {
    const e: Record<string, string> = {};
    const p = projectId.trim();
    if (!p && !keyPreview) e.projectId = 'Enter the project ID, or upload the service-account key to read it from.';
    else if (p && !PROJECT_ID_PATTERN.test(p)) e.projectId = 'Project IDs use lowercase letters, digits and hyphens (6–30 characters).';
    if (keyError) e.key = keyError;
    if (projectMismatch) e.key = `This key belongs to project “${projectMismatch}”, not “${p}”.`;
    for (const [field, platform] of [['webAppId', 'web'], ['androidAppId', 'android'], ['iosAppId', 'ios']] as const) {
      const msg = appIdPlatformMismatch(client[field], platform);
      if (msg) e[field] = msg;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const doSave = () =>
    save.mutate(
      { projectId: projectId.trim() || keyPreview?.projectId || '', ...client, serviceAccountJson: keyJson, phoneAuthEnabled, pushEnabled },
      {
        onSuccess: () => {
          setKeyJson('');
          setKeyPreview(null);
        },
      },
    );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    if (config.configured && config.phoneAuthEnabled && !phoneAuthEnabled) return setConfirm('phone-off');
    if (config.configured && config.pushEnabled && !pushEnabled) return setConfirm('push-off');
    doSave();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {!config.configured && (
        <Callout tone="info" icon={<Flame className="text-info" />} title="Connect Firebase">
          Follow the setup steps at the bottom of this page. At minimum, enter the project ID (for Forgot PIN) and upload the service-account key (for push).
        </Callout>
      )}

      {/* Project and switches */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFA000] text-white">
              <Flame className="size-5" />
            </div>
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Project {config.configured ? <Badge tone="success">Saved</Badge> : <Badge tone="warning">Not configured</Badge>}
              </CardTitle>
              <CardDescription>
                The SPACZ Firebase project. The student and partner apps must be registered in this same project.
                {config.updatedAt && (
                  <>
                    {' '}
                    Last saved <RelativeTime value={config.updatedAt} />
                    {config.updatedBy ? ` by admin #${config.updatedBy}` : ''}.
                  </>
                )}
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field id="fb-project" label="Project ID" error={errors.projectId} hint="Firebase console → Project settings → General → Project ID.">
            <Input
              id="fb-project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value.trim().toLowerCase())}
              placeholder="spacz-app"
              autoComplete="off"
              spellCheck={false}
              className="max-w-md font-mono"
              aria-invalid={!!errors.projectId}
            />
          </Field>
          <div className="grid gap-3 md:grid-cols-2">
            <ToggleRow
              id="fb-phone"
              icon={<Smartphone />}
              title="Phone OTP"
              description="Forgot PIN and OTP login in the student and partner apps. Firebase sends the SMS."
              checked={phoneAuthEnabled}
              onChange={setPhoneAuthEnabled}
            />
            <ToggleRow
              id="fb-push"
              icon={<BellRing />}
              title="Push notifications"
              description="Booking, payment and admin notifications pushed to phones through FCM. The in-app inbox works either way."
              checked={pushEnabled}
              onChange={setPushEnabled}
            />
          </div>
        </CardContent>
      </Card>

      {/* Service-account key */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <KeyRound className="size-5" />
            </div>
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Service-account key{' '}
                {config.serviceAccountConfigured ? <Badge tone="success">Saved</Badge> : <Badge tone={pushEnabled ? 'warning' : 'neutral'}>Not uploaded</Badge>}
              </CardTitle>
              <CardDescription>Sends the push notifications. Encrypted on the server and never shown again after saving.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {config.serviceAccountConfigured && (
            <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-0.5 text-sm">
                <p className="truncate font-mono text-foreground">{config.serviceAccountEmail}</p>
                <p className="text-xs text-muted-foreground">Key ID {config.serviceAccountKeyIdMasked}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setConfirm('remove-key')} disabled={removeKey.isPending}>
                <Trash2 /> Remove key
              </Button>
            </div>
          )}
          <KeyPicker
            hasStoredKey={config.serviceAccountConfigured}
            value={keyJson}
            onChange={onKeyText}
            preview={keyPreview}
            error={errors.key ?? keyError}
          />
        </CardContent>
      </Card>

      {/* App config */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>App config</CardTitle>
            <CardDescription>
              Public values the apps start Firebase with (Project settings → General → Your apps). The apps read them from
              <span className="font-mono"> /api/auth/firebase/config</span>.
            </CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setShowSnippet((s) => !s)}>
            <ClipboardPaste /> Paste from console
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {showSnippet && (
            <div className="space-y-2 rounded-xl border bg-muted/30 p-4">
              <Label htmlFor="fb-snippet">Firebase config snippet</Label>
              <Textarea
                id="fb-snippet"
                value={snippet}
                onChange={(e) => setSnippet(e.target.value)}
                rows={6}
                spellCheck={false}
                className="font-mono text-xs"
                placeholder={'const firebaseConfig = {\n  apiKey: "AIza…",\n  authDomain: "spacz-app.firebaseapp.com",\n  projectId: "spacz-app",\n  …\n};'}
              />
              {errors.snippet && <p className="text-xs text-destructive">{errors.snippet}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowSnippet(false)}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={applySnippet} disabled={!snippet.trim()}>
                  Fill fields
                </Button>
              </div>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <TextField id="fb-api-key" label="Web API key" value={client.webApiKey} onChange={setField('webApiKey')} placeholder="AIza…" />
            <TextField id="fb-sender" label="Sender ID" value={client.messagingSenderId} onChange={setField('messagingSenderId')} placeholder="123456789012" />
            <TextField id="fb-auth-domain" label="Auth domain" value={client.authDomain} onChange={setField('authDomain')} placeholder="spacz-app.firebaseapp.com" />
            <TextField id="fb-bucket" label="Storage bucket" value={client.storageBucket} onChange={setField('storageBucket')} placeholder="spacz-app.appspot.com" />
            <TextField id="fb-android" label="Android app ID" value={client.androidAppId} onChange={setField('androidAppId')} placeholder="1:123456789012:android:…" error={errors.androidAppId} />
            <TextField id="fb-ios" label="iOS app ID" value={client.iosAppId} onChange={setField('iosAppId')} placeholder="1:123456789012:ios:…" error={errors.iosAppId} />
            <TextField id="fb-web" label="Web app ID" value={client.webAppId} onChange={setField('webAppId')} placeholder="1:123456789012:web:…" error={errors.webAppId} hint="Only for browser push in this admin panel." />
            <TextField
              id="fb-vapid"
              label="Web push key (VAPID)"
              value={client.webVapidKey}
              onChange={setField('webVapidKey')}
              placeholder="B…"
              hint="Cloud Messaging → Web configuration → Key pair."
            />
          </div>
        </CardContent>
      </Card>

      <div className="sticky bottom-4 z-10 flex flex-col-reverse items-center gap-2 rounded-2xl border bg-card/95 p-3 shadow-sm backdrop-blur sm:flex-row sm:justify-end">
        {dirty && <p className="mr-auto px-1 text-xs text-muted-foreground">You have unsaved changes.</p>}
        <Button type="submit" loading={save.isPending} disabled={!dirty && config.configured}>
          <ShieldCheck /> {config.configured ? 'Save changes' : 'Save and connect'}
        </Button>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm === 'phone-off' ? 'Turn off phone OTP?' : confirm === 'push-off' ? 'Turn off push notifications?' : 'Remove the service-account key?'}
            </DialogTitle>
            <DialogDescription>
              {confirm === 'phone-off'
                ? 'Students and partners who forgot their PIN will not be able to reset it until you turn this back on.'
                : confirm === 'push-off'
                  ? 'Phones stop receiving notifications within a minute. They still appear in the in-app inbox.'
                  : 'Push stops within a minute. To rotate the key, upload the new one instead; then delete the old key in the Google Cloud console.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={save.isPending || removeKey.isPending}
              onClick={() => {
                const action = confirm;
                setConfirm(null);
                if (action === 'remove-key') removeKey.mutate();
                else if (action === 'phone-off' && config.pushEnabled && !pushEnabled) setConfirm('push-off');
                else doSave();
              }}
            >
              {confirm === 'remove-key' ? 'Remove key' : 'Turn off'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

function KeyPicker({
  hasStoredKey,
  value,
  onChange,
  preview,
  error,
}: {
  hasStoredKey: boolean;
  value: string;
  onChange: (text: string) => void;
  preview: ServiceAccountPreview | null;
  error: string | null | undefined;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [paste, setPaste] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    if (!value) setFileName(null);
  }, [value]);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    // A service-account key is ~2.3 KB; anything this big is the wrong file.
    if (file.size > 20_000) {
      setFileName(null);
      setFileError(`${file.name} is too large to be a service-account key.`);
      onChange('');
      return;
    }
    try {
      const text = await readText(file);
      setFileError(null);
      setFileName(file.name);
      onChange(text);
    } catch {
      setFileError(`${file.name} could not be read.`);
    }
  };
  const shownError = fileError ?? error;

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'flex flex-col items-center gap-2 rounded-xl border border-dashed p-5 text-center transition-colors',
          preview ? 'border-success/50 bg-success/5' : shownError ? 'border-destructive/50 bg-destructive/5' : 'hover:bg-muted/40',
        )}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void readFile(e.dataTransfer.files[0]);
        }}
      >
        <FileJson className="size-6 text-muted-foreground" />
        {preview ? (
          <div className="space-y-0.5 text-sm">
            <p className="font-medium text-foreground">{fileName ?? 'Pasted key'} is ready to save</p>
            <p className="font-mono text-xs text-muted-foreground">
              {preview.clientEmail} · project {preview.projectId}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {hasStoredKey ? 'Upload a new key to replace the saved one, or leave this empty to keep it.' : 'Drop the service-account JSON file here.'}
          </p>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload /> Choose file
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setPaste((p) => !p)}>
            <ClipboardPaste /> Paste JSON
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFileError(null);
                onChange('');
              }}
            >
              Clear
            </Button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Service-account key file"
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {paste && (
        <Textarea
          aria-label="Service-account key JSON"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={6}
          spellCheck={false}
          autoComplete="off"
          className="font-mono text-xs"
          placeholder='{ "type": "service_account", "project_id": "spacz-app", … }'
        />
      )}
      {shownError && <p className="text-xs text-destructive">{shownError}</p>}
    </div>
  );
}

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function ToggleRow({
  id,
  icon,
  title,
  description,
  checked,
  onChange,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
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
          <Switch id={id} checked={checked} onCheckedChange={onChange} />
        </div>
        <p className="text-[13px] text-muted-foreground">{description}</p>
        <p className={cn('text-xs font-medium', checked ? 'text-success' : 'text-muted-foreground')}>{checked ? 'On' : 'Off'}</p>
      </div>
    </div>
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

function TextField({
  id,
  label,
  value,
  onChange,
  placeholder,
  error,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  error?: string;
  hint?: string;
}) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        aria-invalid={!!error}
      />
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Setup guide
// ---------------------------------------------------------------------------

function SetupGuideCard() {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Setup steps</CardTitle>
          <CardDescription>One time, in the Firebase console (console.firebase.google.com).</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Open the <strong className="text-foreground">SPACZ</strong> project (not Strike’s). Copy its Project ID into the field above.</li>
          <li>
            Authentication → Sign-in method → enable <strong className="text-foreground">Phone</strong>. Under Settings → SMS region policy, allow India.
          </li>
          <li>
            Project settings → Your apps: add the student and partner Android apps with their <strong className="text-foreground">SHA-1 and SHA-256</strong>{' '}
            fingerprints (without them Phone OTP fails), and the iOS apps with an APNs key under Cloud Messaging.
          </li>
          <li>Copy the app config into “App config” above (use “Paste from console” for the web snippet).</li>
          <li>
            Project settings → Service accounts → <strong className="text-foreground">Generate new private key</strong>. Upload the downloaded file above, then
            delete it from your computer.
          </li>
          <li>Save. Both status cards turn green within a minute.</li>
        </ol>
      </CardContent>
    </Card>
  );
}
