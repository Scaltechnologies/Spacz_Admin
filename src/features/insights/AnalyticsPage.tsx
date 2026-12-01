import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend as ChartLegend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, Building2, IndianRupee, Library, Ticket, Users } from 'lucide-react';
import { useDashboard } from '@/features/dashboard/api';
import { DonutChart, Legend, type Slice } from '@/features/dashboard/charts';
import { PageHeader } from '@/components/shared/layout-bits';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/primitives';
import { formatMoney, formatNumber } from '@/lib/format';
import { useBookingReport, useHallReport, useRevenueReport, useSignupReport } from './api';
import { presetRange, RangePicker, type RangePreset } from './RangePicker';

const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];
const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Awaiting payment',
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Visual summaries of bookings, revenue, users, vendors and study halls, all from backend data. */
export default function AnalyticsPage() {
  const [preset, setPreset] = useState<RangePreset>('30d');
  const [custom, setCustom] = useState(presetRange('30d'));
  const range = presetRange(preset, custom);
  const valid = range.to >= range.from;

  const revenue = useRevenueReport(range);
  const bookings = useBookingReport(range);
  const halls = useHallReport(range);
  const signups = useSignupReport(range);
  const dashboard = useDashboard();

  const revenueSeries = useMemo(
    () => (revenue.data?.days ?? []).map((d) => ({ date: shortDate(d.date!), Net: d.net, 'SPACZ earnings': d.spaczEarnings })),
    [revenue.data],
  );
  const bookingSeries = useMemo(
    () => (bookings.data?.days ?? []).map((d) => ({ date: shortDate(d.date), Confirmed: d.confirmed, Cancelled: d.cancelled, Expired: d.expired, Other: Math.max(0, d.created - d.confirmed - d.cancelled - d.expired) })),
    [bookings.data],
  );
  const signupSeries = useMemo(
    () => (signups.data?.days ?? []).map((d) => ({ date: shortDate(d.date), Students: d.students, Vendors: d.vendors })),
    [signups.data],
  );
  const statusSlices: Slice[] = (bookings.data?.byStatus ?? []).map((s, i) => ({ key: s.key, label: STATUS_LABEL[s.key] ?? s.key, value: s.count, color: COLORS[i % COLORS.length] }));
  const v = dashboard.data?.vendors;
  const vendorSlices: Slice[] = v
    ? [
        { key: 'approved', label: 'Approved', value: v.approvedVendors, color: COLORS[1] },
        { key: 'pending', label: 'Pending review', value: v.pendingVendors, color: COLORS[2] },
        { key: 'draft', label: 'Not submitted', value: v.draftVendors, color: COLORS[5] },
        { key: 'rejected', label: 'Rejected', value: v.rejectedVendors, color: COLORS[3] },
        { key: 'suspended', label: 'Suspended', value: v.suspendedVendors, color: COLORS[4] },
      ]
    : [];
  const h = dashboard.data?.studyHalls;
  const hallSlices: Slice[] = h
    ? [
        { key: 'active', label: 'Live', value: h.activeStudyHalls, color: COLORS[1] },
        { key: 'pending', label: 'Pending approval', value: h.pendingApproval, color: COLORS[2] },
        { key: 'suspended', label: 'Suspended', value: h.suspendedStudyHalls, color: COLORS[3] },
        { key: 'other', label: 'Draft / other', value: Math.max(0, h.totalStudyHalls - h.activeStudyHalls - h.pendingApproval - h.suspendedStudyHalls), color: COLORS[5] },
      ]
    : [];
  const topHalls = (halls.data?.halls ?? []).slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Analytics"
        description="Bookings, revenue, users, vendors and study hall performance from live platform data."
        actions={<RangePicker preset={preset} custom={custom} onChange={(p, c) => (setPreset(p), setCustom(c))} />}
      />
      {!valid ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat icon={<IndianRupee />} label="Net revenue" value={revenue.data ? formatMoney(revenue.data.totals.net) : undefined} sub={revenue.data && `${formatMoney(revenue.data.totals.spaczEarnings)} SPACZ earnings`} loading={revenue.isLoading} />
            <Stat icon={<Ticket />} label="Bookings created" value={bookings.data ? formatNumber(bookings.data.total) : undefined} sub={bookings.data && `${formatNumber(bookings.data.byStatus.find((s) => s.key === 'CONFIRMED')?.count ?? 0)} confirmed`} loading={bookings.isLoading} />
            <Stat icon={<Users />} label="New students" value={signups.data ? formatNumber(signups.data.students) : undefined} sub={dashboard.data?.users && `${formatNumber(dashboard.data.users.totalUsers)} in total`} loading={signups.isLoading} />
            <Stat icon={<Building2 />} label="New vendors" value={signups.data ? formatNumber(signups.data.vendors) : undefined} sub={v && `${formatNumber(v.totalVendors)} in total`} loading={signups.isLoading} />
          </div>

          <ChartCard title="Revenue" description="Net revenue (payments − refunds) and SPACZ earnings per day" icon={<IndianRupee />} query={revenue}>
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={revenueSeries} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} width={70} tickFormatter={(n) => formatMoney(n, { compact: true })} />
                <Tooltip formatter={(n) => formatMoney(Number(n))} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <ChartLegend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="Net" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.15} />
                <Area type="monotone" dataKey="SPACZ earnings" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          <div className="grid gap-4 xl:grid-cols-3">
            <ChartCard className="xl:col-span-2" title="Bookings" description="Bookings created per day, by outcome" icon={<Ticket />} query={bookings}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={bookingSeries} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} width={32} />
                  <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                  <ChartLegend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Confirmed" stackId="b" fill="var(--chart-2)" />
                  <Bar dataKey="Other" name="Awaiting payment" stackId="b" fill="var(--chart-1)" />
                  <Bar dataKey="Cancelled" stackId="b" fill="var(--chart-4)" />
                  <Bar dataKey="Expired" stackId="b" fill="var(--chart-6)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Booking status" description="All bookings created in the period" icon={<BarChart3 />} query={bookings}>
              {statusSlices.length ? (
                <div className="space-y-4">
                  <DonutChart data={statusSlices} centerLabel="bookings" centerValue={bookings.data?.total ?? 0} />
                  <Legend data={statusSlices} total={bookings.data?.total} />
                </div>
              ) : (
                <EmptyState className="py-8" title="No bookings in this period" />
              )}
            </ChartCard>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <ChartCard title="Sign-ups" description="New student and vendor accounts per day" icon={<Users />} query={signups}>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={signupSeries} margin={{ left: 8, right: 8 }}>
                  <XAxis dataKey="date" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} width={32} />
                  <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                  <ChartLegend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Students" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Vendors" fill="var(--chart-3)" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Vendors" description="Current status of all vendors" icon={<Building2 />} query={dashboard}>
              {vendorSlices.length ? (
                <div className="space-y-4">
                  <DonutChart data={vendorSlices} centerLabel="vendors" centerValue={v?.totalVendors ?? 0} />
                  <Legend data={vendorSlices} total={v?.totalVendors} />
                </div>
              ) : (
                <EmptyState className="py-8" title="Vendor figures unavailable" />
              )}
            </ChartCard>
            <ChartCard title="Study halls" description="Current status of all study halls" icon={<Library />} query={dashboard}>
              {hallSlices.length ? (
                <div className="space-y-4">
                  <DonutChart data={hallSlices} centerLabel="halls" centerValue={h?.totalStudyHalls ?? 0} />
                  <Legend data={hallSlices} total={h?.totalStudyHalls} />
                </div>
              ) : (
                <EmptyState className="py-8" title="Study hall figures unavailable" />
              )}
            </ChartCard>
          </div>

          <ChartCard title="Top study halls" description="By net revenue in the period; occupancy is for today" icon={<Library />} query={halls}>
            {topHalls.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-2 pr-4 font-medium">Study hall</th>
                      <th className="py-2 pr-4 text-right font-medium">Bookings</th>
                      <th className="py-2 pr-4 text-right font-medium">Confirmed</th>
                      <th className="py-2 pr-4 text-right font-medium">Net revenue</th>
                      <th className="py-2 pr-4 text-right font-medium">Occupancy today</th>
                      <th className="py-2 text-right font-medium">Commission</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {topHalls.map((r) => (
                      <tr key={r.studyHallId}>
                        <td className="py-2 pr-4">
                          <div className="font-medium">{r.name}</div>
                          <div className="text-xs text-muted-foreground">{[r.vendorName, r.city].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td className="py-2 pr-4 text-right tabular">{formatNumber(r.bookings)}</td>
                        <td className="py-2 pr-4 text-right tabular">{formatNumber(r.confirmedBookings)}</td>
                        <td className="py-2 pr-4 text-right tabular">{formatMoney(r.netRevenue)}</td>
                        <td className="py-2 pr-4 text-right tabular">{r.seats ? `${r.occupancyTodayPercent}% (${r.occupiedToday}/${r.seats})` : '—'}</td>
                        <td className="py-2 text-right tabular">{r.commissionPercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState className="py-8" title="No study halls yet" />
            )}
          </ChartCard>
        </>
      )}
    </div>
  );
}

function Stat({ icon, label, value, sub, loading }: { icon: React.ReactNode; label: string; value?: string; sub?: string | false | null; loading?: boolean }) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground [&_svg]:size-4">
        {icon} {label}
      </div>
      {loading ? <Skeleton className="mt-2 h-8 w-28" /> : <div className="mt-1 text-[26px] leading-tight font-semibold tracking-tight tabular">{value ?? '—'}</div>}
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

function ChartCard({
  title,
  description,
  icon,
  query,
  className,
  children,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  query: { isLoading: boolean; error: unknown; refetch: () => unknown };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-muted-foreground">
          {icon} {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <Skeleton className="h-56 w-full rounded-xl" />
        ) : query.error ? (
          <ErrorState compact error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
