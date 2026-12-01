import { Info } from 'lucide-react';
import { BookingsTable } from './BookingsTable';
import { BOOKINGS_REFRESH_MS } from './api';
import { PageHeader } from '@/components/shared/layout-bits';
import { Tooltip } from '@/components/ui/primitives';

export default function BookingsPage() {
  return (
    <div>
      <PageHeader
        title="Bookings"
        description={
          <span className="inline-flex items-center gap-1.5">
            Every seat booking across SPACZ. Amounts in INR, times in IST.
            <Tooltip content="Read-only: the backend exposes no admin confirm, cancel or refund endpoints.">
              <Info className="size-3.5 cursor-help" aria-label="About booking actions" />
            </Tooltip>
          </span>
        }
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs text-muted-foreground" role="status">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2 rounded-full bg-success" />
            </span>
            Live · refreshes every {BOOKINGS_REFRESH_MS / 1000}s
          </span>
        }
      />
      <BookingsTable showHallFilter showUserFilter exportable />
    </div>
  );
}
