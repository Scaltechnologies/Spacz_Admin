import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, CheckCheck } from 'lucide-react';
import { useInbox, useMarkRead, useUnreadCount } from '@/features/engagement/api';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/menus';
import { Skeleton } from '@/components/ui/primitives';
import { ErrorState } from '@/components/shared/states';
import { RelativeTime } from '@/components/shared/layout-bits';
import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { InboxNotification } from '@/lib/api/types';

/** Where an inbox item points, from its entityType/entityId. */
function targetOf(n: InboxNotification): string | null {
  if (!n.entityType || !n.entityId) return null;
  switch (n.entityType) {
    case 'VENDOR':
      return `/vendors/${n.entityId}`;
    case 'STUDY_HALL':
      return `/studyhalls/${n.entityId}`;
    case 'BOOKING':
      return `/bookings?open=${n.entityId}`;
    case 'WITHDRAWAL':
      return `/withdrawals?open=${n.entityId}`;
    case 'USER':
    case 'USER_ACCOUNT':
      return `/users/${n.entityId}`;
    default:
      return null;
  }
}

/** The signed-in admin's own inbox (vendor/hall submissions, withdrawal requests, announcements). */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const unread = useUnreadCount();
  const inbox = useInbox(open);
  const mark = useMarkRead();
  const navigate = useNavigate();
  const count = unread.data?.unread ?? 0;
  // The bell is hidden on backends without the notification service rather than showing an error badge.
  if (unread.isError) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}>
          <Bell />
          {count > 0 && (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white tabular">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="text-sm font-semibold">Notifications</span>
          <Button size="sm" variant="ghost" disabled={!count || mark.isPending} onClick={() => mark.mutate('all')}>
            <CheckCheck /> Mark all read
          </Button>
        </div>
        <div className="scrollbar-thin max-h-[26rem] overflow-y-auto">
          {inbox.isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : inbox.error ? (
            <ErrorState compact error={inbox.error} onRetry={() => void inbox.refetch()} />
          ) : !inbox.data?.content.length ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">You’re all caught up.</p>
          ) : (
            <ul className="divide-y">
              {inbox.data.content.map((n) => {
                const to = targetOf(n);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={cn('flex w-full cursor-pointer gap-3 px-4 py-3 text-left hover:bg-muted/60', !n.read && 'bg-primary-soft/40')}
                      onClick={() => {
                        if (!n.read) mark.mutate(n.id);
                        if (to) {
                          setOpen(false);
                          navigate(to);
                        }
                      }}
                    >
                      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{n.title}</span>
                        <span className="line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          {humanize(n.category)} · <RelativeTime value={n.createdAt} />
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
