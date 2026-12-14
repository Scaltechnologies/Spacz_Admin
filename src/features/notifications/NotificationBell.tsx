import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Bell, BellOff, CheckCheck, Send } from 'lucide-react';
import { useInbox, useMarkAllRead, useMarkRead, useUnreadCount, type InboxNotification } from './api';
import { InboxRow } from './components';
import { adminHref } from './meta';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/menus';
import { Skeleton } from '@/components/ui/primitives';

/** Header bell: unread badge (polled) and a quick inbox popover. */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const unread = useUnreadCount();
  const inbox = useInbox({ page: 0, size: 6 }, { enabled: open });
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const count = unread.data ?? 0;

  const openItem = (n: InboxNotification) => {
    if (!n.read) markRead.mutate(n.id);
    setOpen(false);
    navigate(adminHref(n) ?? `/notifications?open=${n.id}`);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}>
          <Bell />
          {count > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white ring-2 ring-background tabular">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] max-w-[calc(100vw-1.5rem)] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Notifications</p>
            <p className="text-xs text-muted-foreground">{count ? `${count} unread` : 'You’re all caught up'}</p>
          </div>
          {count > 0 && (
            <Button variant="ghost" size="xs" onClick={() => markAll.mutate()} loading={markAll.isPending}>
              <CheckCheck /> Mark all read
            </Button>
          )}
        </div>
        <div className="scrollbar-thin max-h-[420px] overflow-y-auto p-1.5">
          {inbox.isLoading ? (
            <div className="space-y-2 p-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : !inbox.data?.content.length ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
                <BellOff className="size-5" />
              </span>
              <p className="text-sm font-medium">No notifications yet</p>
              <p className="text-xs text-muted-foreground">Approval requests and platform alerts show up here.</p>
            </div>
          ) : (
            inbox.data.content.map((n) => <InboxRow key={n.id} n={n} compact onOpen={openItem} />)
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t p-2">
          <Button variant="ghost" size="sm" asChild onClick={() => setOpen(false)}>
            <Link to="/notifications">View all</Link>
          </Button>
          <Button size="sm" asChild onClick={() => setOpen(false)}>
            <Link to="/notifications/send">
              <Send /> Send notification
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
