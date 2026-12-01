import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BellRing, Megaphone, Send, Smartphone } from 'lucide-react';
import { usePushStatus, useSendAnnouncement, useSentAnnouncements } from './api';
import { PageHeader, RelativeTime } from '@/components/shared/layout-bits';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { ImageUploadField } from '@/components/shared/ImageUploadField';
import { Callout, EmptyState, ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, NativeSelect, Skeleton, Switch } from '@/components/ui/primitives';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { formatNumber, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { NotificationAudience, SendNotificationInput } from '@/lib/api/types';

const AUDIENCES: { value: NotificationAudience | 'USERS'; label: string }[] = [
  { value: 'USER', label: 'All students' },
  { value: 'VENDOR', label: 'All partners' },
  { value: 'ALL', label: 'Everyone' },
  { value: 'ADMIN', label: 'All admins' },
  { value: 'USERS', label: 'Specific accounts…' },
];
const CATEGORIES = ['ANNOUNCEMENT', 'OFFER', 'ACCOUNT', 'BOOKING', 'PAYOUT', 'SYSTEM'] as const;

/** Mirrors SendNotificationRequest. */
const sendSchema = z
  .object({
    audience: z.enum(['USER', 'VENDOR', 'ADMIN', 'ALL', 'USERS']),
    userIds: z.string(),
    category: z.enum(CATEGORIES),
    title: z.string().trim().min(1, 'Title is required').max(160, 'At most 160 characters'),
    body: z.string().trim().min(1, 'Write a message').max(1000, 'At most 1000 characters'),
    imageUrl: z.union([z.literal(''), z.string().trim().url('Enter a full https:// URL').max(500)]),
    push: z.boolean(),
    highPriority: z.boolean(),
  })
  .refine((v) => v.audience !== 'USERS' || parseIds(v.userIds).ok, { path: ['userIds'], message: 'Enter 1–500 account IDs separated by commas' });
type SendValues = z.infer<typeof sendSchema>;

function parseIds(raw: string): { ok: boolean; ids: number[] } {
  const parts = raw.split(/[\s,]+/).filter(Boolean);
  const ids = parts.map(Number);
  const ok = parts.length > 0 && parts.length <= 500 && ids.every((n) => Number.isInteger(n) && n > 0);
  return { ok, ids: [...new Set(ids)] };
}

function PushStatusCard() {
  const { data, isLoading, error } = usePushStatus();
  if (isLoading) return <Skeleton className="h-20 rounded-2xl" />;
  if (error || !data) return null;
  const enabled = data.provider !== 'DISABLED';
  return (
    <Callout
      tone={enabled ? 'success' : 'warning'}
      icon={<Smartphone className={enabled ? 'text-success' : 'text-amber-600'} />}
      title={enabled ? `Push notifications are on (${data.provider})` : 'Push notifications are off'}
    >
      {enabled ? 'Registered devices: ' : 'Firebase credentials are not configured, so messages reach the in-app inbox only. Devices: '}
      {Object.entries(data.devices)
        .map(([role, n]) => `${humanize(role === 'USER' ? 'students' : role === 'VENDOR' ? 'partners' : role)} ${formatNumber(n)}`)
        .join(' · ')}
    </Callout>
  );
}

function SendCard() {
  const send = useSendAnnouncement();
  const [confirm, setConfirm] = useState<SendNotificationInput | null>(null);
  const [uploading, setUploading] = useState(false);
  const form = useForm<SendValues>({
    resolver: zodResolver(sendSchema),
    defaultValues: { audience: 'USER', userIds: '', category: 'ANNOUNCEMENT', title: '', body: '', imageUrl: '', push: true, highPriority: false },
  });
  const { errors } = form.formState;
  const audience = form.watch('audience');
  const submit = form.handleSubmit((v) => {
    const body: SendNotificationInput = {
      ...(v.audience === 'USERS' ? { userIds: parseIds(v.userIds).ids } : { audience: v.audience }),
      category: v.category,
      title: v.title.trim(),
      body: v.body.trim(),
      imageUrl: v.imageUrl.trim() || null,
      push: v.push,
      highPriority: v.highPriority,
    };
    setConfirm(body);
  });
  const doSend = () =>
    confirm &&
    send.mutate(confirm, {
      onSuccess: () => form.reset({ ...form.getValues(), title: '', body: '', imageUrl: '' }),
      onError: (e) => {
        if (isApiError(e) && e.fieldErrors.length) {
          for (const fe of e.fieldErrors) form.setError((fe.field === 'targeted' ? 'userIds' : fe.field) as keyof SendValues, { message: fe.message });
          return;
        }
        toastError(e, 'Could not send the announcement');
      },
      onSettled: () => setConfirm(null),
    });
  const target = confirm?.userIds ? `${formatNumber(confirm.userIds.length)} selected account(s)` : AUDIENCES.find((a) => a.value === confirm?.audience)?.label.toLowerCase();

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="size-4 text-muted-foreground" aria-hidden /> New announcement
            </CardTitle>
            <CardDescription>Lands in each recipient’s in-app inbox and, if enabled, as a push notification.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="a-aud">Send to</Label>
              <NativeSelect id="a-aud" {...form.register('audience')}>
                {AUDIENCES.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="a-cat">Category</Label>
              <NativeSelect id="a-cat" {...form.register('category')}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {humanize(c)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          {audience === 'USERS' && (
            <div className="grid gap-2">
              <Label htmlFor="a-ids">Account IDs</Label>
              <Input id="a-ids" className="font-mono" placeholder="12, 48, 311" aria-invalid={!!errors.userIds} {...form.register('userIds')} />
              <p className={cn('text-xs', errors.userIds ? 'text-destructive' : 'text-muted-foreground')}>{errors.userIds?.message ?? 'Up to 500, comma separated. IDs are on each user’s page.'}</p>
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="a-title">
              Title <span className="text-destructive">*</span>
            </Label>
            <Input id="a-title" maxLength={160} aria-invalid={!!errors.title} {...form.register('title')} />
            {errors.title && <p className="text-xs text-destructive">{errors.title.message}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="a-body">
              Message <span className="text-destructive">*</span>
            </Label>
            <Textarea id="a-body" rows={4} maxLength={1000} aria-invalid={!!errors.body} {...form.register('body')} />
            <p className={cn('text-xs', errors.body ? 'text-destructive' : 'text-muted-foreground')}>{errors.body?.message ?? `${form.watch('body').length} / 1000`}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="a-img">Image (optional)</Label>
            <ImageUploadField
              id="a-img"
              value={form.watch('imageUrl')}
              onChange={(url) => form.setValue('imageUrl', url, { shouldDirty: true, shouldValidate: true })}
              onUploadingChange={setUploading}
              disabled={send.isPending}
            />
            {errors.imageUrl && <p className="text-xs text-destructive">{errors.imageUrl.message}</p>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-4 rounded-xl border p-3">
              <span className="text-sm">Also send as push</span>
              <Switch checked={form.watch('push')} onCheckedChange={(v) => form.setValue('push', v)} />
            </label>
            <label className="flex items-center justify-between gap-4 rounded-xl border p-3">
              <span className="text-sm">High priority</span>
              <Switch checked={form.watch('highPriority')} onCheckedChange={(v) => form.setValue('highPriority', v)} />
            </label>
          </div>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" loading={send.isPending} disabled={uploading}>
            <Send /> Review & send
          </Button>
        </CardFooter>
      </form>
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Send to ${target}?`}
        description={
          <div className="space-y-2">
            <p className="font-medium text-foreground">{confirm?.title}</p>
            <p className="whitespace-pre-line">{confirm?.body}</p>
            <p className="text-xs">Sent messages can’t be recalled.</p>
          </div>
        }
        confirmLabel="Send now"
        pending={send.isPending}
        onConfirm={doSend}
      />
    </Card>
  );
}

function SentList() {
  const [page, setPage] = useState(0);
  const { data, isLoading, error, refetch } = useSentAnnouncements({ page, size: 15 });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BellRing className="size-4 text-muted-foreground" aria-hidden /> Sent by admins
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : !data?.content.length ? (
          <EmptyState icon={<Megaphone className="size-6" />} title="Nothing sent yet" />
        ) : (
          <>
            <ul className="divide-y">
              {data.content.map((n) => (
                <li key={n.id} className="space-y-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{n.title}</span>
                    <Badge tone="neutral">{n.audience ? humanize(n.audience === 'USER' ? 'students' : n.audience === 'VENDOR' ? 'partners' : n.audience) : `Account #${n.recipientUserId}`}</Badge>
                    {n.pushStatus && <StatusBadge status={n.pushStatus} />}
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{n.body}</p>
                  <p className="text-xs text-muted-foreground">
                    <RelativeTime value={n.createdAt} /> · {humanize(n.category)}
                    {(n.pushSuccess > 0 || n.pushFailure > 0) && ` · push ${formatNumber(n.pushSuccess)} delivered, ${formatNumber(n.pushFailure)} failed`}
                  </p>
                </li>
              ))}
            </ul>
            {data.totalPages > 1 && (
              <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-foreground">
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
      </CardContent>
    </Card>
  );
}

export default function AnnouncementsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Announcements" description="Message students, partners or admins in their inbox and on their phones." />
      <PushStatusCard />
      <div className="grid gap-6 xl:grid-cols-2">
        <SendCard />
        <SentList />
      </div>
    </div>
  );
}
