import { Check, Trash2 } from 'lucide-react';
import { RelativeTime } from '@/components/shared/layout-bits';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import type { InboxNotification } from './api';
import { categoryMeta, PUSH_META } from './meta';
import type { PushStatus } from './api';

export function CategoryTile({ category, className }: { category: string; className?: string }) {
  const meta = categoryMeta(category);
  const Icon = meta.icon;
  return (
    <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-[18px]', meta.tile, className)} aria-hidden>
      <Icon />
    </span>
  );
}

export function PushStatusBadge({ status, success, failure }: { status: PushStatus; success?: number; failure?: number }) {
  const meta = PUSH_META[status] ?? PUSH_META.NOT_REQUESTED;
  const counts = status === 'SENT' || status === 'FAILED' ? ` ${success ?? 0}✓${failure ? ` ${failure}✗` : ''}` : '';
  return (
    <Tooltip content={meta.hint}>
      <span>
        <Badge tone={meta.tone}>
          {meta.label}
          {counts && <span className="tabular opacity-80">{counts}</span>}
        </Badge>
      </span>
    </Tooltip>
  );
}

/** One inbox row: click opens it; hover shows mark-read and delete. */
export function InboxRow({
  n,
  compact,
  onOpen,
  onMarkRead,
  onDelete,
}: {
  n: InboxNotification;
  compact?: boolean;
  onOpen: (n: InboxNotification) => void;
  onMarkRead?: (n: InboxNotification) => void;
  onDelete?: (n: InboxNotification) => void;
}) {
  return (
    <div
      className={cn(
        'group relative flex gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-muted/60',
        !n.read && 'bg-primary-soft/40',
      )}
    >
      <button type="button" onClick={() => onOpen(n)} className="absolute inset-0 cursor-pointer rounded-xl" aria-label={`Open: ${n.title}`} />
      <CategoryTile category={n.category} />
      <div className="pointer-events-none min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className={cn('text-sm leading-snug', n.read ? 'font-medium text-foreground/90' : 'font-semibold')}>{n.title}</p>
          <RelativeTime value={n.createdAt} className="shrink-0 text-[11px] text-muted-foreground" />
        </div>
        <p className={cn('mt-0.5 text-[13px] text-muted-foreground', compact ? 'line-clamp-2' : 'line-clamp-3')}>{n.body}</p>
        {!compact && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{categoryMeta(n.category).label}</Badge>
            {n.broadcast && <Badge tone="violet">Team-wide</Badge>}
          </div>
        )}
      </div>
      {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
      {(onMarkRead || onDelete) && (
        <div className="absolute top-2 right-2 z-[1] hidden gap-1 rounded-lg border bg-card p-0.5 shadow-sm group-focus-within:flex group-hover:flex">
          {onMarkRead && !n.read && (
            <Tooltip content="Mark as read">
              <button type="button" onClick={() => onMarkRead(n)} className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Mark as read">
                <Check className="size-4" />
              </button>
            </Tooltip>
          )}
          {onDelete && (
            <Tooltip content="Delete">
              <button type="button" onClick={() => onDelete(n)} className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Delete">
                <Trash2 className="size-4" />
              </button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
}
