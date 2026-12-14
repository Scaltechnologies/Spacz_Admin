import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Globe,
  GraduationCap,
  ImageIcon,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { usePushStatus, useSendNotification, type Audience, type NotificationCategory } from './api';
import { CategoryTile } from './components';
import { AUDIENCE_LABEL, categoryMeta, COMPOSE_CATEGORIES, SCREEN_OPTIONS } from './meta';
import { usePerson, type Person } from './people';
import { RecipientPicker, MAX_RECIPIENTS } from './RecipientPicker';
import { PageHeader } from '@/components/shared/layout-bits';
import { Callout } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Label, NativeSelect, Switch } from '@/components/ui/primitives';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toastSuccess } from '@/lib/api/mutations';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type Target = 'PEOPLE' | Audience;

const TARGETS: { value: Target; label: string; hint: string; icon: LucideIcon; role?: string }[] = [
  { value: 'PEOPLE', label: 'Specific people', hint: 'Pick students, partners or admins by name', icon: UserRound },
  { value: 'USER', label: 'All students', hint: 'Everyone using the student app', icon: GraduationCap, role: 'USER' },
  { value: 'VENDOR', label: 'All partners', hint: 'Every study hall partner', icon: Building2, role: 'VENDOR' },
  { value: 'ADMIN', label: 'All admins', hint: 'The admin team', icon: ShieldCheck, role: 'ADMIN' },
  { value: 'ALL', label: 'Everyone', hint: 'Students, partners and admins', icon: Globe },
];

const TEMPLATES: { label: string; category: NotificationCategory; title: string; body: string; screen?: string }[] = [
  {
    label: 'New offer',
    category: 'OFFER',
    title: 'A new offer just went live 🎉',
    body: 'Save on your next study hall booking. Open SPACZ to see the offer before it ends.',
    screen: 'offers',
  },
  {
    label: 'Maintenance',
    category: 'SYSTEM',
    title: 'Scheduled maintenance tonight',
    body: 'SPACZ will be unavailable from 1:00 AM to 2:00 AM IST for planned maintenance. Your bookings are not affected.',
  },
  {
    label: 'Payout update',
    category: 'PAYOUT',
    title: 'Payout schedule update',
    body: 'Partner payouts are now processed every Monday. Check your wallet for the latest balance.',
    screen: 'vendor-withdrawal',
  },
  {
    label: 'Exam season',
    category: 'ANNOUNCEMENT',
    title: 'Exam season is here 📚',
    body: 'Seats fill up fast before exams. Book your favourite study hall early to keep your spot.',
    screen: 'explore',
  },
];

const TITLE_MAX = 160;
const BODY_MAX = 1000;

export default function SendNotificationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const pushStatus = usePushStatus();
  const send = useSendNotification();

  const initialTarget = (['USER', 'VENDOR', 'ADMIN', 'ALL'] as const).find((a) => a === params.get('audience'));
  const [target, setTarget] = useState<Target>(initialTarget ?? 'PEOPLE');
  const [selected, setSelected] = useState<Map<number, Person>>(new Map());
  const [category, setCategory] = useState<NotificationCategory>('ANNOUNCEMENT');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [screen, setScreen] = useState('');
  const [push, setPush] = useState(true);
  const [highPriority, setHighPriority] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ count: number; label: string } | null>(null);

  // ?to=12,34 pre-selects people (from a user or partner page).
  const preselect = (params.get('to') ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 10);
  const devices = pushStatus.data?.devices ?? {};
  const pushOn = pushStatus.data?.provider === 'FCM';
  const people = [...selected.values()];
  const roles = new Set(people.map((p) => p.role));

  const reach = (() => {
    if (target === 'PEOPLE') return null;
    if (target === 'ALL') return Object.values(devices).reduce((a, b) => a + b, 0);
    return devices[target] ?? 0;
  })();

  // Deep-link choices for whoever receives it.
  const screenGroups = (() => {
    const groups: { label: string; options: { value: string; label: string }[] }[] = [];
    const forStudents = target === 'USER' || target === 'ALL' || (target === 'PEOPLE' && roles.has('USER'));
    const forPartners = target === 'VENDOR' || target === 'ALL' || (target === 'PEOPLE' && roles.has('VENDOR'));
    if (forStudents) groups.push({ label: 'Student app', options: SCREEN_OPTIONS.USER });
    if (forPartners) groups.push({ label: 'Partner app', options: SCREEN_OPTIONS.VENDOR });
    return groups;
  })();

  const recipientLabel =
    target === 'PEOPLE'
      ? people.length === 1
        ? people[0].name
        : `${people.length} people`
      : AUDIENCE_LABEL[target];

  const validate = () => {
    const e: Record<string, string> = {};
    if (target === 'PEOPLE' && people.length === 0) e.recipients = 'Choose at least one person.';
    if (!title.trim()) e.title = 'Add a title.';
    if (!body.trim()) e.body = 'Write a message.';
    if (imageUrl.trim() && !/^https:\/\/\S+$/i.test(imageUrl.trim())) e.imageUrl = 'Use a full https:// image link.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const doSend = () => {
    send.mutate(
      {
        ...(target === 'PEOPLE' ? { userIds: people.map((p) => p.id) } : { audience: target }),
        category,
        title: title.trim(),
        body: body.trim(),
        imageUrl: imageUrl.trim() || undefined,
        data: screen ? { screen } : undefined,
        push,
        highPriority,
      },
      {
        onSuccess: (created) => {
          setConfirming(false);
          setResult({ count: target === 'PEOPLE' ? created.length : 1, label: recipientLabel });
          toastSuccess('Notification sent', `To ${recipientLabel}.`);
        },
        onError: () => setConfirming(false),
      },
    );
  };

  const reset = () => {
    setResult(null);
    setTitle('');
    setBody('');
    setImageUrl('');
    setScreen('');
    setSelected(new Map());
    setErrors({});
  };

  if (result) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Card className="flex flex-col items-center gap-4 p-8 text-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-success/15 text-success">
            <CheckCircle2 className="size-8" />
          </span>
          <div className="space-y-1">
            <h2 className="text-xl font-semibold">Sent to {result.label}</h2>
            <p className="text-sm text-muted-foreground">
              It is in their notifications inbox now{push && pushOn ? ' and is being pushed to their phones' : ''}. Delivery results appear in the Sent tab in a few seconds.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={() => navigate('/notifications?tab=sent')}>
              View delivery status
            </Button>
            <Button onClick={reset}>
              <Send /> Send another
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {preselect.map((id) => (
        <Preselect key={id} id={id} onResolved={(p) => setSelected((m) => (m.has(p.id) ? m : new Map(m).set(p.id, p)))} />
      ))}
      <PageHeader
        eyebrow={
          <Link to="/notifications" className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft className="size-3" /> Notifications
          </Link>
        }
        title="Send a notification"
        description="Reach chosen students and partners by name, or a whole audience at once. It lands in their in-app inbox and, when push is on, on their phones."
      />

      {!pushOn && pushStatus.data && (
        <Callout tone="warning" icon={<AlertTriangle className="text-amber-600" />} title="Push is not configured on the server">
          Notifications will reach in-app inboxes only. Add the Firebase credentials (FCM_CREDENTIALS_BASE64) to send phone pushes.
        </Callout>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* 1. Recipients */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>
                  <Step n={1} /> Who should get it?
                </CardTitle>
                <CardDescription>Choose people by name, or everyone in an audience.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5" role="radiogroup" aria-label="Recipients">
                {TARGETS.map((t) => {
                  const active = target === t.value;
                  const count = t.value === 'ALL' ? Object.values(devices).reduce((a, b) => a + b, 0) : t.role ? devices[t.role] : undefined;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setTarget(t.value)}
                      className={cn(
                        'flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all',
                        active ? 'border-primary bg-primary-soft/50 ring-2 ring-primary/20' : 'hover:border-foreground/20 hover:bg-muted/40',
                      )}
                    >
                      <span className={cn('flex size-8 items-center justify-center rounded-lg', active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                        <t.icon className="size-4" />
                      </span>
                      <span>
                        <span className="block text-sm font-medium">{t.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {count !== undefined && pushOn ? `${formatNumber(count)} device${count === 1 ? '' : 's'}` : t.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {target === 'PEOPLE' ? (
                <>
                  <RecipientPicker
                    selected={selected}
                    onToggle={(p) =>
                      setSelected((m) => {
                        const next = new Map(m);
                        if (next.has(p.id)) next.delete(p.id);
                        else if (next.size < MAX_RECIPIENTS) next.set(p.id, p);
                        return next;
                      })
                    }
                    onClear={() => setSelected(new Map())}
                  />
                  {errors.recipients && <p className="text-xs text-destructive">{errors.recipients}</p>}
                </>
              ) : (
                <Callout tone={target === 'ALL' ? 'warning' : 'info'} icon={<Zap className={target === 'ALL' ? 'text-amber-600' : 'text-info'} />}>
                  {target === 'ALL'
                    ? 'This goes to every student, partner and admin. Use it for platform-wide news only.'
                    : `Every account in “${AUDIENCE_LABEL[target]}” receives it, including people who join later and open their inbox.`}
                </Callout>
              )}
            </CardContent>
          </Card>

          {/* 2. Message */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>
                  <Step n={2} /> Message
                </CardTitle>
                <CardDescription>Keep the title short: phones show about 40 characters.</CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATES.map((t) => (
                  <Button
                    key={t.label}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      setCategory(t.category);
                      setTitle(t.title);
                      setBody(t.body);
                      setScreen(t.screen ?? '');
                    }}
                  >
                    <Sparkles className="size-3" /> {t.label}
                  </Button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Type</Label>
                <div className="flex flex-wrap gap-2">
                  {COMPOSE_CATEGORIES.map((c) => {
                    const meta = categoryMeta(c.value);
                    const active = category === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setCategory(c.value)}
                        title={c.hint}
                        aria-pressed={active}
                        className={cn(
                          'inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border pr-3 pl-1 text-[13px] font-medium transition-colors',
                          active ? 'border-primary bg-primary-soft/60' : 'bg-card hover:bg-muted',
                        )}
                      >
                        <CategoryTile category={c.value} className="size-7 rounded-full [&_svg]:size-3.5" />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field label="Title" htmlFor="n-title" error={errors.title} counter={`${title.length}/${TITLE_MAX}`}>
                <Input
                  id="n-title"
                  value={title}
                  maxLength={TITLE_MAX}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Your hall is featured this week"
                  aria-invalid={!!errors.title}
                />
              </Field>

              <Field label="Message" htmlFor="n-body" error={errors.body} counter={`${body.length}/${BODY_MAX}`}>
                <Textarea
                  id="n-body"
                  value={body}
                  maxLength={BODY_MAX}
                  rows={5}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write what you want them to know…"
                  aria-invalid={!!errors.body}
                />
              </Field>

              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Image (optional)" htmlFor="n-image" error={errors.imageUrl} hint="An https:// link to a banner image.">
                  <div className="relative">
                    <ImageIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input id="n-image" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" className="pl-9" aria-invalid={!!errors.imageUrl} />
                  </div>
                </Field>
                <Field label="When tapped, open" htmlFor="n-screen" hint={screenGroups.length ? undefined : 'Choose recipients to see the screens their app offers.'}>
                  <NativeSelect id="n-screen" value={screen} onChange={(e) => setScreen(e.target.value)} className="w-full">
                    <option value="">The message itself</option>
                    {screenGroups.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
            </CardContent>
          </Card>

          {/* 3. Delivery */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>
                  <Step n={3} /> Delivery
                </CardTitle>
                <CardDescription>The message always goes to the in-app inbox.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              <ToggleRow
                id="n-push"
                title="Push to phones"
                description={pushOn ? 'Shows on the lock screen. People who muted this type only get it in the inbox.' : 'Push is off on the server; inbox only.'}
                checked={push}
                onChange={setPush}
              />
              <ToggleRow
                id="n-priority"
                title="High priority"
                description="Delivers immediately, even in battery saver. Use only for urgent messages."
                checked={highPriority && push}
                disabled={!push}
                onChange={setHighPriority}
              />
            </CardContent>
          </Card>

          <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
            <Button variant="outline" asChild>
              <Link to="/notifications">Cancel</Link>
            </Button>
            <Button size="lg" onClick={() => validate() && setConfirming(true)}>
              <Send /> Review and send
            </Button>
          </div>
        </div>

        {/* Live preview */}
        <div className="xl:sticky xl:top-20 xl:self-start">
          <Preview title={title} body={body} imageUrl={imageUrl} category={category} recipientLabel={recipientLabel} reach={reach} />
        </div>
      </div>

      <Dialog open={confirming} onOpenChange={(o) => !send.isPending && setConfirming(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send this notification?</DialogTitle>
            <DialogDescription>It can’t be unsent. Recipients can delete it from their inbox.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 rounded-xl border bg-muted/30 p-4 text-sm">
            <dt className="text-muted-foreground">To</dt>
            <dd className="font-medium">
              {recipientLabel}
              {target === 'PEOPLE' && people.length > 1 && (
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  {people
                    .slice(0, 6)
                    .map((p) => p.name)
                    .join(', ')}
                  {people.length > 6 ? ` and ${people.length - 6} more` : ''}
                </span>
              )}
            </dd>
            <dt className="text-muted-foreground">Type</dt>
            <dd>{categoryMeta(category).label}</dd>
            <dt className="text-muted-foreground">Title</dt>
            <dd className="font-medium">{title}</dd>
            <dt className="text-muted-foreground">Delivery</dt>
            <dd>{push ? (pushOn ? `Inbox + push${highPriority ? ' (high priority)' : ''}` : 'Inbox (push is off on the server)') : 'Inbox only'}</dd>
          </dl>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)} disabled={send.isPending}>
              Back to editing
            </Button>
            <Button onClick={doSend} loading={send.isPending}>
              <Send /> Send now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Resolves a ?to= account id into a named person, then hands it to the composer once. */
function Preselect({ id, onResolved }: { id: number; onResolved: (p: Person) => void }) {
  const person = usePerson(id);
  const p = person.data;
  useEffect(() => {
    if (p) onResolved(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id]);
  return null;
}

function Step({ n }: { n: number }) {
  return (
    <span className="mr-2 inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular" aria-hidden>
      {n}
    </span>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  counter,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  counter?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-2">
      <div className="flex items-center justify-between">
        <Label htmlFor={htmlFor}>{label}</Label>
        {counter && <span className="text-xs text-muted-foreground tabular">{counter}</span>}
      </div>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ToggleRow({
  id,
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 rounded-xl border p-4', disabled && 'opacity-60')}>
      <div className="space-y-1">
        <Label htmlFor={id}>{title}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function Preview({
  title,
  body,
  imageUrl,
  category,
  recipientLabel,
  reach,
}: {
  title: string;
  body: string;
  imageUrl: string;
  category: NotificationCategory;
  recipientLabel: string;
  reach: number | null;
}) {
  const t = title.trim() || 'Your notification title';
  const b = body.trim() || 'Your message appears here. Write something clear and helpful.';
  const validImage = /^https:\/\/\S+$/i.test(imageUrl.trim());
  const now = new Date();
  const time = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Live preview</p>
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <Smartphone className="size-3.5" /> {recipientLabel || 'No recipients yet'}
          {reach !== null && ` · ${formatNumber(reach)} devices`}
        </span>
      </div>

      {/* Phone lock screen */}
      <div className="mx-auto w-full max-w-[340px] rounded-[2.6rem] border-[10px] border-neutral-900 bg-neutral-900 shadow-2xl dark:border-neutral-700">
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-indigo-500 via-sky-500 to-teal-400 px-3 pt-3 pb-10">
          <div className="mx-auto mb-6 h-5 w-24 rounded-full bg-neutral-900" aria-hidden />
          <div className="mb-6 text-center text-white">
            <div className="text-5xl font-light tracking-tight tabular">{time}</div>
            <div className="text-sm opacity-90">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          </div>
          <div className="rounded-2xl bg-white/85 p-3 text-neutral-900 shadow-lg backdrop-blur-md">
            <div className="mb-1 flex items-center gap-2 text-[11px] text-neutral-600">
              <span className="flex size-5 items-center justify-center rounded-md bg-[#1976ED] text-[9px] font-bold text-white">S</span>
              <span className="font-semibold tracking-wide">SPACZ</span>
              <span className="ml-auto">now</span>
            </div>
            <p className="line-clamp-1 text-[13px] font-semibold">{t}</p>
            <p className="line-clamp-3 text-[12px] leading-snug text-neutral-700">{b}</p>
            {validImage && <img src={imageUrl.trim()} alt="" className="mt-2 h-28 w-full rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
          </div>
        </div>
      </div>

      {/* In-app inbox card */}
      <Card className="p-3">
        <p className="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">In the app inbox</p>
        <div className="flex gap-3 rounded-xl bg-primary-soft/40 p-3">
          <CategoryTile category={category} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold">{t}</p>
              <span className="shrink-0 text-[11px] text-muted-foreground">Just now</span>
            </div>
            <p className="mt-0.5 line-clamp-3 text-[13px] text-muted-foreground">{b}</p>
          </div>
          <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden />
        </div>
      </Card>
    </div>
  );
}
