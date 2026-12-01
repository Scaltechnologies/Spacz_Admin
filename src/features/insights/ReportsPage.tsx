import { useState } from 'react';
import { Download, FileBarChart, IndianRupee, Library, Ticket } from 'lucide-react';
import { bookingsApi, useBookings } from '@/features/bookings/api';
import { PageHeader } from '@/components/shared/layout-bits';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/menus';
import { Label, NativeSelect, Skeleton } from '@/components/ui/primitives';
import { toastError } from '@/lib/api/mutations';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { downloadFile, timestampForFile, toCsv } from '@/lib/utils';
import type { Booking, BookingStatus } from '@/lib/api/types';
import { useHallReport, useRevenueReport, type Range } from './api';
import { presetRange, RangePicker, type RangePreset } from './RangePicker';

const PAGE_SIZE = 25;
const EXPORT_PAGE = 200;
const EXPORT_MAX_ROWS = 10_000;

/** Structured booking, revenue and operational reports with date filters and CSV export. */
export default function ReportsPage() {
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [custom, setCustom] = useState(presetRange('30d'));
  const range = presetRange(preset, custom);
  const valid = range.to >= range.from;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Reports"
        description="Booking, revenue and operational reports for a date range. Export any report as CSV."
        actions={<RangePicker preset={preset} custom={custom} onChange={(p, c) => (setPreset(p), setCustom(c))} />}
      />
      {valid && (
        <Tabs defaultValue="bookings">
          <TabsList>
            <TabsTrigger value="bookings">
              <Ticket className="size-4" /> Bookings
            </TabsTrigger>
            <TabsTrigger value="revenue">
              <IndianRupee className="size-4" /> Revenue
            </TabsTrigger>
            <TabsTrigger value="operational">
              <Library className="size-4" /> Operational
            </TabsTrigger>
          </TabsList>
          <TabsContent value="bookings" className="mt-6">
            <BookingsReport range={range} />
          </TabsContent>
          <TabsContent value="revenue" className="mt-6">
            <RevenueReportView range={range} />
          </TabsContent>
          <TabsContent value="operational" className="mt-6">
            <OperationalReport range={range} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

// ── Bookings ───────────────────────────────────────────────────────────────────────────────────

const BOOKING_COLUMNS = [
  { header: 'Reference', value: (b: Booking) => b.bookingReference },
  { header: 'Created', value: (b: Booking) => b.createdAt },
  { header: 'Status', value: (b: Booking) => b.status },
  { header: 'Study hall', value: (b: Booking) => b.studyHallName ?? b.studyHallId },
  { header: 'City', value: (b: Booking) => b.studyHallCity ?? '' },
  { header: 'Seat', value: (b: Booking) => b.seatNumber ?? '' },
  { header: 'Student ID', value: (b: Booking) => b.userId },
  { header: 'Plan', value: (b: Booking) => b.plan },
  { header: 'Start', value: (b: Booking) => b.startDate },
  { header: 'End', value: (b: Booking) => b.endDate },
  { header: 'Base (INR)', value: (b: Booking) => b.baseAmount ?? '' },
  { header: 'Discount (INR)', value: (b: Booking) => b.discountAmount ?? '' },
  { header: 'Offer', value: (b: Booking) => b.offerTitle ?? '' },
  { header: 'Platform charges (INR)', value: (b: Booking) => b.platformCharges ?? '' },
  { header: 'Taxes (INR)', value: (b: Booking) => b.taxes ?? '' },
  { header: 'Total (INR)', value: (b: Booking) => b.totalPrice },
  { header: 'Cancellation reason', value: (b: Booking) => b.cancellationReason ?? '' },
];

function BookingsReport({ range }: { range: Range }) {
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const params = { from: range.from, to: range.to, status: status || undefined, page, size: PAGE_SIZE, sort: 'createdAt,desc' };
  const { data, isLoading, error, refetch, isFetching } = useBookings(params);

  async function exportCsv() {
    setExporting(true);
    try {
      const rows: Booking[] = [];
      for (let p = 0; rows.length < EXPORT_MAX_ROWS; p++) {
        const res = await bookingsApi.list({ ...params, page: p, size: EXPORT_PAGE });
        rows.push(...res.content);
        if (res.last) break;
      }
      downloadFile(`spacz-bookings-${range.from}_${range.to}-${timestampForFile()}.csv`, toCsv(rows, BOOKING_COLUMNS));
    } catch (e) {
      toastError(e, 'Could not export the bookings report');
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-4">
        <div>
          <CardTitle>Bookings report</CardTitle>
          <CardDescription>Bookings whose dates overlap {formatDate(range.from)} – {formatDate(range.to)}</CardDescription>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="rb-status">Status</Label>
            <NativeSelect id="rb-status" value={status} onChange={(e) => (setStatus(e.target.value as BookingStatus | ''), setPage(0))}>
              <option value="">All statuses</option>
              <option value="PENDING">Awaiting payment</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="EXPIRED">Expired</option>
            </NativeSelect>
          </div>
          <Button variant="outline" onClick={() => void exportCsv()} loading={exporting} disabled={!data?.totalElements}>
            <Download /> Export CSV
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : !data?.content.length ? (
          <EmptyState className="py-10" icon={<FileBarChart className="size-6" />} title="No bookings in this period" />
        ) : (
          <>
            <div className={`overflow-x-auto ${isFetching ? 'opacity-70' : ''}`}>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 pr-4 font-medium">Booking</th>
                    <th className="py-2 pr-4 font-medium">Study hall</th>
                    <th className="py-2 pr-4 font-medium">Dates</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.content.map((b) => (
                    <tr key={b.id}>
                      <td className="py-2 pr-4">
                        <div className="font-mono text-xs">{b.bookingReference}</div>
                        <div className="text-xs text-muted-foreground">{formatDateTime(b.createdAt)}</div>
                      </td>
                      <td className="py-2 pr-4">
                        {b.studyHallName ?? `#${b.studyHallId}`}
                        <div className="text-xs text-muted-foreground">Seat {b.seatNumber ?? '—'} · {b.plan.toLowerCase()}</div>
                      </td>
                      <td className="py-2 pr-4 whitespace-nowrap">
                        {formatDate(b.startDate)} – {formatDate(b.endDate)}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="py-2 text-right tabular">{formatMoney(b.totalPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2 text-sm text-muted-foreground">
              {formatNumber(data.totalElements)} bookings · page {page + 1} of {Math.max(1, data.totalPages)}
              <Button size="sm" variant="outline" disabled={data.first} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={data.last} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

// ── Revenue ────────────────────────────────────────────────────────────────────────────────────

function RevenueReportView({ range }: { range: Range }) {
  const { data, isLoading, error, refetch } = useRevenueReport(range);
  const days = data?.days ?? [];

  function exportCsv() {
    if (!data) return;
    const rows = [...days, { ...data.totals, date: 'TOTAL' }];
    downloadFile(
      `spacz-revenue-${range.from}_${range.to}-${timestampForFile()}.csv`,
      toCsv(rows, [
        { header: 'Date', value: (r) => r.date ?? '' },
        { header: 'Payments', value: (r) => r.payments },
        { header: 'Collected (INR)', value: (r) => r.collected },
        { header: 'Refunded (INR)', value: (r) => r.refunded },
        { header: 'Net revenue (INR)', value: (r) => r.net },
        { header: 'Commission (INR)', value: (r) => r.commission },
        { header: 'Platform charges (INR)', value: (r) => r.platformCharges },
        { header: 'Taxes (INR)', value: (r) => r.taxes },
        { header: 'SPACZ earnings (INR)', value: (r) => r.spaczEarnings },
      ]),
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-4">
        <div>
          <CardTitle>Revenue report</CardTitle>
          <CardDescription>Per day: money received, refunds and SPACZ earnings (commission at each hall’s / vendor’s rate, fees, taxes)</CardDescription>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!data}>
          <Download /> Export CSV
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 text-right font-medium">Payments</th>
                  <th className="py-2 pr-4 text-right font-medium">Collected</th>
                  <th className="py-2 pr-4 text-right font-medium">Refunded</th>
                  <th className="py-2 pr-4 text-right font-medium">Net revenue</th>
                  <th className="py-2 pr-4 text-right font-medium">Commission</th>
                  <th className="py-2 text-right font-medium">SPACZ earnings</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {[...days].reverse().map((d) => (
                  <tr key={d.date} className={d.payments === 0 && d.refunded === 0 ? 'text-muted-foreground' : ''}>
                    <td className="py-2 pr-4 whitespace-nowrap">{formatDate(d.date)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatNumber(d.payments)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(d.collected)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(d.refunded)}</td>
                    <td className="py-2 pr-4 text-right font-medium tabular">{formatMoney(d.net)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(d.commission)}</td>
                    <td className="py-2 text-right tabular">{formatMoney(d.spaczEarnings)}</td>
                  </tr>
                ))}
              </tbody>
              {data && (
                <tfoot className="border-t-2 font-semibold">
                  <tr>
                    <td className="py-2 pr-4">Total</td>
                    <td className="py-2 pr-4 text-right tabular">{formatNumber(data.totals.payments)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(data.totals.collected)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(data.totals.refunded)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(data.totals.net)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(data.totals.commission)}</td>
                    <td className="py-2 text-right tabular">{formatMoney(data.totals.spaczEarnings)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Operational ────────────────────────────────────────────────────────────────────────────────

function OperationalReport({ range }: { range: Range }) {
  const { data, isLoading, error, refetch } = useHallReport(range);
  const halls = data?.halls ?? [];

  function exportCsv() {
    downloadFile(
      `spacz-operations-${range.from}_${range.to}-${timestampForFile()}.csv`,
      toCsv(halls, [
        { header: 'Study hall ID', value: (h) => h.studyHallId },
        { header: 'Study hall', value: (h) => h.name },
        { header: 'City', value: (h) => h.city ?? '' },
        { header: 'Status', value: (h) => h.status },
        { header: 'Vendor', value: (h) => h.vendorName ?? h.vendorId },
        { header: 'Seats', value: (h) => h.seats },
        { header: 'Bookings', value: (h) => h.bookings },
        { header: 'Confirmed', value: (h) => h.confirmedBookings },
        { header: 'Cancelled', value: (h) => h.cancelledBookings },
        { header: 'Occupied today', value: (h) => h.occupiedToday },
        { header: 'Occupancy today (%)', value: (h) => h.occupancyTodayPercent },
        { header: 'Net revenue (INR)', value: (h) => h.netRevenue },
        { header: 'Commission (%)', value: (h) => h.commissionPercent },
      ]),
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-end justify-between gap-4">
        <div>
          <CardTitle>Operational report</CardTitle>
          <CardDescription>Every study hall: seats, bookings created in the period, net revenue, today’s occupancy and commission</CardDescription>
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!halls.length}>
          <Download /> Export CSV
        </Button>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : error ? (
          <ErrorState compact error={error} onRetry={() => void refetch()} />
        ) : !halls.length ? (
          <EmptyState className="py-10" icon={<Library className="size-6" />} title="No study halls yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-4 font-medium">Study hall</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 text-right font-medium">Seats</th>
                  <th className="py-2 pr-4 text-right font-medium">Bookings</th>
                  <th className="py-2 pr-4 text-right font-medium">Cancelled</th>
                  <th className="py-2 pr-4 text-right font-medium">Occupancy today</th>
                  <th className="py-2 pr-4 text-right font-medium">Net revenue</th>
                  <th className="py-2 text-right font-medium">Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {halls.map((h) => (
                  <tr key={h.studyHallId}>
                    <td className="py-2 pr-4">
                      <div className="font-medium">{h.name}</div>
                      <div className="text-xs text-muted-foreground">{[h.vendorName, h.city].filter(Boolean).join(' · ')}</div>
                    </td>
                    <td className="py-2 pr-4">
                      <StatusBadge status={h.status} />
                    </td>
                    <td className="py-2 pr-4 text-right tabular">{formatNumber(h.seats)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatNumber(h.bookings)}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatNumber(h.cancelledBookings)}</td>
                    <td className="py-2 pr-4 text-right tabular">{h.seats ? `${h.occupancyTodayPercent}%` : '—'}</td>
                    <td className="py-2 pr-4 text-right tabular">{formatMoney(h.netRevenue)}</td>
                    <td className="py-2 text-right tabular">{h.commissionPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
