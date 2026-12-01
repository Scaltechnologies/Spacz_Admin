import { useMemo, useState } from 'react';
import { CalendarDays, Info, Layers } from 'lucide-react';
import { useHallLayout } from './api';
import { SEAT_LEGEND } from '@/components/shared/SeatGrid';
import { ErrorState } from '@/components/shared/states';
import { SectionTitle } from '@/components/shared/layout-bits';
import { Input } from '@/components/ui/input';
import { Label, Skeleton, Tooltip } from '@/components/ui/primitives';
import { addDaysISO, formatMoney, formatNumber, humanize, todayIST } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { BlockLayout, LayoutCell, LayoutCellType } from '@/lib/api/types';

type SeatState = 'available' | 'booked' | 'reserved' | 'maintenance' | 'inactive';

function cellSeatState(c: LayoutCell): SeatState {
  if (c.status === 'INACTIVE') return 'inactive';
  if (c.status === 'MAINTENANCE') return 'maintenance';
  if (c.status === 'RESERVED') return 'reserved';
  if (c.available === false) return 'booked';
  return 'available';
}

const SEAT_STYLE: Record<SeatState, string> = {
  available: 'bg-success/15 text-success ring-success/40',
  booked: 'bg-primary/80 text-primary-foreground ring-primary',
  reserved: 'bg-violet-500/15 text-violet-700 ring-violet-500/40 dark:text-violet-300',
  maintenance: 'bg-orange-500/15 text-orange-700 ring-orange-500/40 dark:text-orange-300',
  inactive: 'bg-muted text-muted-foreground/70 ring-border line-through',
};

/** Non-seat cells: short glyph + style. EMPTY renders as blank space. */
const FEATURE: Record<Exclude<LayoutCellType, 'SEAT' | 'EMPTY'>, { short: string; style: string }> = {
  WALKWAY: { short: '', style: 'bg-muted/60' },
  ENTRANCE: { short: 'IN', style: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold' },
  EXIT: { short: 'OUT', style: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold' },
  TABLE: { short: 'T', style: 'bg-amber-700/15 text-amber-800 dark:text-amber-300' },
  WALL: { short: '', style: 'bg-foreground/70' },
  PILLAR: { short: '', style: 'bg-foreground/40 rounded-full' },
  RECEPTION: { short: 'R', style: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold' },
  STAIRS: { short: 'ST', style: 'bg-stone-500/20 text-stone-700 dark:text-stone-300' },
  LIFT: { short: 'L', style: 'bg-stone-500/20 text-stone-700 dark:text-stone-300' },
  RESTROOM: { short: 'WC', style: 'bg-teal-500/15 text-teal-700 dark:text-teal-300' },
  AC: { short: 'AC', style: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300' },
  OTHER: { short: '•', style: 'bg-muted text-muted-foreground' },
};

const featureLabel = (t: LayoutCellType) => (t === 'AC' ? 'AC unit' : humanize(t));

const FEATURE_LEGEND: LayoutCellType[] = ['WALKWAY', 'ENTRANCE', 'EXIT', 'TABLE', 'WALL', 'PILLAR', 'RECEPTION', 'STAIRS', 'LIFT', 'RESTROOM', 'AC'];

function BlockGrid({ block }: { block: BlockLayout }) {
  const layout = block.layout;
  const counts = useMemo(() => {
    const c: Record<SeatState, number> = { available: 0, booked: 0, reserved: 0, maintenance: 0, inactive: 0 };
    for (const cell of layout?.cells ?? []) if (cell.type === 'SEAT') c[cellSeatState(cell)]++;
    return c;
  }, [layout]);
  if (!layout || !layout.rows || !layout.columns) {
    return <p className="text-sm text-muted-foreground">No layout drawn for this block yet.</p>;
  }
  const seats = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium">
          {block.name}{' '}
          <span className="font-normal text-muted-foreground">
            · {formatNumber(seats)} seats · {layout.rows}×{layout.columns}
            {block.dailyPrice != null && ` · ${formatMoney(block.dailyPrice)}/day`}
            {block.monthlyPrice != null && ` · ${formatMoney(block.monthlyPrice)}/month`}
          </span>
        </div>
        <div className="text-xs text-muted-foreground tabular">
          {formatNumber(counts.available)} free · {formatNumber(counts.booked)} booked
        </div>
      </div>
      <div className="scrollbar-thin overflow-x-auto rounded-xl border bg-muted/20 p-3">
        <div
          role="grid"
          aria-label={`${block.name} layout`}
          className="grid w-max gap-1"
          style={{ gridTemplateColumns: `repeat(${layout.columns}, 2.25rem)`, gridTemplateRows: `repeat(${layout.rows}, 2.25rem)` }}
        >
          {layout.cells.map((c) => {
            const pos = { gridRow: c.row, gridColumn: c.column };
            if (c.type === 'EMPTY') return <div key={`${c.row}:${c.column}`} style={pos} aria-hidden />;
            if (c.type === 'SEAT') {
              const st = cellSeatState(c);
              return (
                <Tooltip
                  key={`${c.row}:${c.column}`}
                  content={
                    <span>
                      Seat {c.seatNumber} · {humanize(c.seatType)} · {SEAT_LEGEND.find((l) => l.state === st)?.label}
                      {c.pricePerDay != null && ` · ${formatMoney(c.pricePerDay)}/day`}
                    </span>
                  }
                >
                  <div
                    role="gridcell"
                    style={pos}
                    className={cn('flex items-center justify-center rounded-md text-[10px] font-medium ring-1 ring-inset tabular', SEAT_STYLE[st])}
                  >
                    {c.seatNumber}
                  </div>
                </Tooltip>
              );
            }
            const f = FEATURE[c.type] ?? FEATURE.OTHER;
            return (
              <Tooltip key={`${c.row}:${c.column}`} content={c.label || featureLabel(c.type)}>
                <div role="gridcell" style={pos} className={cn('flex items-center justify-center rounded-md text-[9px]', f.style)}>
                  {f.short}
                </div>
              </Tooltip>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Physical hall layout from GET /api/studyhalls/{id}/layout, with availability for a date range. */
export function HallLayoutView({ hallId }: { hallId: number }) {
  const [start, setStart] = useState(todayIST());
  const [end, setEnd] = useState(todayIST());
  const valid = !!start && !!end && end >= start && end <= addDaysISO(start, 366);
  const { data, isLoading, error, refetch, isFetching } = useHallLayout(hallId, start, end, valid);
  const floors = [...(data?.floors ?? [])].sort((a, b) => a.displayOrder - b.displayOrder || a.floorNumber - b.floorNumber);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <SectionTitle className="mb-0">
          <span className="inline-flex items-center gap-2">
            Hall layout <CalendarDays className="size-4 text-muted-foreground" aria-hidden />
          </span>
        </SectionTitle>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`layout-from-${hallId}`} className="text-xs text-muted-foreground">
              From
            </Label>
            <Input id={`layout-from-${hallId}`} type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-40" />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`layout-to-${hallId}`} className="text-xs text-muted-foreground">
              To
            </Label>
            <Input id={`layout-to-${hallId}`} type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} className="w-40" />
          </div>
        </div>
      </div>
      {!valid && <p className="text-sm text-destructive">Choose an end date on or after the start date (within a year).</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {SEAT_LEGEND.map((l) => (
          <span key={l.state} className="inline-flex items-center gap-1.5">
            <span className={cn('size-3.5 rounded-[4px] ring-1 ring-inset', SEAT_STYLE[l.state])} aria-hidden />
            {l.label}
          </span>
        ))}
        {FEATURE_LEGEND.map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <span className={cn('flex size-3.5 items-center justify-center rounded-[4px] text-[7px]', FEATURE[t as keyof typeof FEATURE].style)} aria-hidden />
            {featureLabel(t)}
          </span>
        ))}
      </div>
      {isLoading ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : error ? (
        <ErrorState compact error={error} onRetry={() => void refetch()} title="Layout unavailable" />
      ) : !floors.length ? (
        <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground">
          <Layers className="size-5" aria-hidden />
          The vendor has not drawn a floor layout yet.
        </div>
      ) : (
        <div className={cn('space-y-8', isFetching && 'opacity-70')}>
          {floors.map((f) => (
            <section key={f.id} className="space-y-4">
              <h4 className="flex items-center gap-2 text-sm font-semibold">
                <Layers className="size-4 text-muted-foreground" aria-hidden />
                {f.name || `Floor ${f.floorNumber}`}
                {f.description && <span className="font-normal text-muted-foreground">· {f.description}</span>}
              </h4>
              {[...f.blocks]
                .sort((a, b) => a.displayOrder - b.displayOrder)
                .map((b) => (
                  <BlockGrid key={b.id} block={b} />
                ))}
            </section>
          ))}
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Info className="size-3.5" aria-hidden /> Read-only. Vendors edit the layout in the partner app.
          </p>
        </div>
      )}
    </div>
  );
}
