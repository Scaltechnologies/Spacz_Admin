import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BellOff, CheckCheck, ExternalLink, Inbox, Megaphone, Radio, Send, Smartphone, Trash2, Users } from 'lucide-react';
import {
  useDeleteNotification,
  useInbox,
  useMarkAllRead,
  useMarkRead,
  usePushStatus,
  useSentNotifications,
  useUnreadCount,
  type InboxNotification,
  type NotificationCategory,
  type SentNotification,
} from './api';
import { CategoryTile, InboxRow, PushStatusBadge } from './components';
import { ADMIN_INBOX_CATEGORIES, AUDIENCE_LABEL, adminHref, categoryMeta, dayBucket } from './meta';
import { usePerson } from './people';
import { PageHeader, RelativeTime } from '@/components/shared/layout-bits';
import { ErrorState } from '@/components/shared/states';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, Skeleton } from '@/components/ui/primitives';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/menus';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useUrlState } from '@/hooks';
import { formatDateTime, formatNumber } from '@/lib/format';
import { ROLE_META } from '@/lib/status';
import { cn } from '@/lib/utils';

export default function NotificationsPage() {
  const url = useUrlState();
  const tab = url.getEnum('tab', ['inbox', 'sent'], 'inbox')!;
  const unread = useUnreadCount();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Communication"
        title="Notifications"
        description="Your team inbox for approval requests and platform alerts, and every message the admin team has sent to students and partners."
        actions={
          <Button asChild>
            <Link to="/notifications/send">
              <Send /> New notification
            </Link>
          </Button>
        }
      />

      <PushStatusStrip />

      <Tabs value={tab} onValueChange={(t) => url.set({ tab: t === 'inbox' ? undefined : t, page: undefined, open: undefined }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="inbox">
            <Inbox className="size-4" /> Inbox {unread.data ? <Badge tone="danger">{unread.data}</Badge> : null}
          </TabsTrigger>
          <TabsTrigger value="sent">
            <Megaphone className="size-4" /> Sent
          </TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-6">
          <InboxTab />
        </TabsContent>
        <TabsContent value="sent" className="mt-6">
          <SentTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PushStatusStrip() {
  const { data } = usePushStatus();
  if (!data) return null;
  const on = data.provider === 'FCM';
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <div className={cn('flex items-center gap-3 rounded-2xl border p-4', on ? 'bg-success/5' : 'bg-warning/10')}>
        <span className={cn('flex size-9 items-center justify-center rounded-xl', on ? 'bg-success/15 text-success' : 'bg-warning/20 text-amber-700')}>
          <Radio className="size-4" />
        </span>
        <div>
          <p className="text-sm font-semibold">{on ? 'Push is on' : 'Push is off'}</p>
          <p className="text-xs text-muted-foreground">{on ? 'Firebase Cloud Messaging' : 'Messages go to in-app inboxes only'}</p>
        </div>
      </div>
      {(['USER', 'VENDOR', 'ADMIN'] as const).map((role) => (
        <div key={role} className="flex items-center gap-3 rounded-2xl border p-4">
          <span className="flex size-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <Smartphone className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold tabular">{formatNumber(data.devices?.[role] ?? 0)}</p>
            <p className="text-xs text-muted-foreground">{role === 'USER' ? 'Student' : role === 'VENDOR' ? 'Partner' : 'Admin'} devices</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

type InboxFilter = 'ALL' | 'UNREAD' | NotificationCategory;

function InboxTab() {
  const url = useUrlState();
  const navigate = useNavigate();
  const filter = (url.get('filter') || 'ALL') as InboxFilter;
  const [size, setSize] = useState(20);
  const inbox = useInbox({
    category: filter === 'ALL' || filter === 'UNREAD' ? undefined : filter,
    unreadOnly: filter === 'UNREAD',
    page: 0,
    size,
  });
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const remove = useDeleteNotification();
  const openId = url.getInt('open', 0) || null;
  const [viewing, setViewing] = useState<InboxNotification | null>(null);
  const shown = viewing ?? inbox.data?.content.find((n) => n.id === openId) ?? null;

  const groups = useMemo(() => {
    const map = new Map<string, InboxNotification[]>();
    (inbox.data?.content ?? []).forEach((n) => {
      const k = dayBucket(n.createdAt);
      map.set(k, [...(map.get(k) ?? []), n]);
    });
    return [...map.entries()];
  }, [inbox.data]);

  const open = (n: InboxNotification) => {
    if (!n.read) markRead.mutate(n.id);
    const href = adminHref(n);
    if (href) navigate(href);
    else setViewing({ ...n, read: true });
  };

  const filters: { value: InboxFilter; label: string }[] = [
    { value: 'ALL', label: 'All' },
    { value: 'UNREAD', label: `Unread${unread.data ? ` (${unread.data})` : ''}` },
    ...ADMIN_INBOX_CATEGORIES.map((c) => ({ value: c as InboxFilter, label: categoryMeta(c).label })),
  ];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filter">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => {
                setSize(20);
                url.set({ filter: f.value === 'ALL' ? undefined : f.value }, { replace: true });
              }}
              className={cn(
                'h-8 cursor-pointer rounded-full border px-3 text-[13px] font-medium transition-colors',
                filter === f.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => markAll.mutate()} loading={markAll.isPending} disabled={!unread.data}>
          <CheckCheck /> Mark all read
        </Button>
      </div>

      <div className="p-2 sm:p-3">
        {inbox.isLoading ? (
          <div className="space-y-2 p-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
        ) : inbox.error ? (
          <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />
        ) : !groups.length ? (
          <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <BellOff className="size-6" />
            </span>
            <div>
              <p className="font-medium">{filter === 'UNREAD' ? 'No unread notifications' : 'Nothing here yet'}</p>
              <p className="text-sm text-muted-foreground">New partner and hall approval requests and student sign-ups appear here.</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map(([label, items]) => (
              <section key={label}>
                <h3 className="px-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{label}</h3>
                <div className="space-y-0.5">
                  {items.map((n) => (
                    <InboxRow key={n.id} n={n} onOpen={open} onMarkRead={(x) => markRead.mutate(x.id)} onDelete={(x) => remove.mutate(x.id)} />
                  ))}
                </div>
              </section>
            ))}
            {!inbox.data?.last && (
              <div className="flex justify-center pt-2 pb-3">
                <Button variant="outline" size="sm" loading={inbox.isFetching} onClick={() => setSize((s) => s + 20)}>
                  Load more
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog
        open={!!shown}
        onOpenChange={(o) => {
          if (!o) {
            setViewing(null);
            url.set({ open: undefined }, { replace: true });
          }
        }}
      >
        <DialogContent>
          {shown && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <CategoryTile category={shown.category} />
                  <div>
                    <DialogTitle>{shown.title}</DialogTitle>
                    <p className="text-xs text-muted-foreground">
                      {categoryMeta(shown.category).label} · {formatDateTime(shown.createdAt)}
                    </p>
                  </div>
                </div>
                <DialogDescription className="pt-2 text-sm whitespace-pre-line text-foreground">{shown.body}</DialogDescription>
              </DialogHeader>
              {shown.imageUrl && <img src={shown.imageUrl} alt="" className="max-h-64 w-full rounded-xl object-cover" />}
              <DialogFooter>
                <Button
                  variant="destructive-outline"
                  onClick={() => {
                    remove.mutate(shown.id);
                    setViewing(null);
                    url.set({ open: undefined }, { replace: true });
                  }}
                >
                  <Trash2 /> Delete
                </Button>
                {adminHref(shown) && (
                  <Button onClick={() => navigate(adminHref(shown)!)}>
                    <ExternalLink /> Open
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function SentTab() {
  const url = useUrlState();
  const page = url.getInt('page', 0, { min: 0 });
  const sent = useSentNotifications({ page, size: 20 });

  if (sent.isLoading) return <Skeleton className="h-96 rounded-2xl" />;
  if (sent.error) {
    return (
      <Card>
        <ErrorState error={sent.error} onRetry={() => void sent.refetch()} />
      </Card>
    );
  }
  const rows = sent.data?.content ?? [];
  if (!rows.length) {
    return (
      <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Send className="size-6" />
        </span>
        <div>
          <p className="font-medium">No notifications sent yet</p>
          <p className="text-sm text-muted-foreground">Messages you send to students, partners or admins are listed here with their delivery status.</p>
        </div>
        <Button asChild>
          <Link to="/notifications/send">
            <Send /> Send the first one
          </Link>
        </Button>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <ul className="divide-y">
        {rows.map((n) => (
          <SentRow key={n.id} n={n} />
        ))}
      </ul>
      {(sent.data?.totalPages ?? 1) > 1 && (
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            Page {page + 1} of {sent.data!.totalPages}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => url.set({ page: page - 1 })} aria-label="Previous page">
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={sent.data!.last} onClick={() => url.set({ page: page + 1 })} aria-label="Next page">
              Next
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function SentRow({ n }: { n: SentNotification }) {
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
      <CategoryTile category={n.category} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{n.title}</p>
          <Badge tone="neutral">{categoryMeta(n.category).label}</Badge>
        </div>
        <p className="line-clamp-2 text-[13px] text-muted-foreground">{n.body}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            To <Recipient n={n} />
          </span>
          {n.createdBy && (
            <span className="inline-flex items-center gap-1">
              by <SenderName id={n.createdBy} />
            </span>
          )}
          {n.data?.screen && <span>Opens “{n.data.screen}”</span>}
        </div>
      </div>
      <div className="flex shrink-0 flex-row items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
        <PushStatusBadge status={n.pushStatus} success={n.pushSuccess} failure={n.pushFailure} />
        <RelativeTime value={n.createdAt} className="text-xs text-muted-foreground" />
      </div>
    </li>
  );
}

function Recipient({ n }: { n: SentNotification }) {
  const person = usePerson(n.recipientUserId);
  if (!n.recipientUserId) {
    return (
      <Badge tone="violet">
        <Users className="size-3" /> {AUDIENCE_LABEL[n.audience] ?? n.audience}
      </Badge>
    );
  }
  const p = person.data;
  return (
    <Link to={`/users/${n.recipientUserId}`} className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary hover:underline">
      <Avatar name={p?.name ?? '?'} src={p?.avatarUrl} className="size-5 text-[9px]" />
      {p?.name ?? `Account #${n.recipientUserId}`}
      {p && <Badge tone={ROLE_META[p.role]?.tone ?? 'neutral'}>{ROLE_META[p.role]?.label ?? p.role}</Badge>}
    </Link>
  );
}

function SenderName({ id }: { id: number }) {
  const person = usePerson(id);
  return <span className="font-medium text-foreground/80">{person.data?.name ?? `Admin #${id}`}</span>;
}
