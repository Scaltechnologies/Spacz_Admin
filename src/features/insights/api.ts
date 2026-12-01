import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';

/** studyhall-service InsightsService.RevenueDay (date is null for the totals row). */
export interface RevenueDay {
  date: string | null;
  payments: number;
  collected: number;
  refunded: number;
  /** collected − refunded (completed and pending refunds) */
  net: number;
  commission: number;
  platformCharges: number;
  taxes: number;
  /** commission + platform charges + taxes */
  spaczEarnings: number;
}

export interface RevenueReport {
  from: string;
  to: string;
  currency: string;
  totals: RevenueDay;
  days: RevenueDay[];
  generatedAt: string;
}

export interface CountByKey {
  key: string;
  count: number;
}

export interface BookingDay {
  date: string;
  created: number;
  confirmed: number;
  cancelled: number;
  expired: number;
}

export interface BookingReport {
  from: string;
  to: string;
  total: number;
  byStatus: CountByKey[];
  byPlan: CountByKey[];
  days: BookingDay[];
  generatedAt: string;
}

export interface HallPerformance {
  studyHallId: number;
  name: string;
  city: string | null;
  status: string;
  vendorId: number;
  vendorName: string | null;
  seats: number;
  bookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  occupiedToday: number;
  occupancyTodayPercent: number;
  netRevenue: number;
  commissionPercent: number;
}

export interface HallReport {
  from: string;
  to: string;
  halls: HallPerformance[];
  generatedAt: string;
}

export interface SignupReport {
  from: string;
  to: string;
  students: number;
  vendors: number;
  days: { date: string; students: number; vendors: number }[];
}

export interface Range {
  from: string;
  to: string;
}

const insightKey = (kind: string, r?: Range) => ['insights', kind, r?.from, r?.to] as const;

export const insightsApi = {
  revenueToday: (signal?: AbortSignal) => api.get<RevenueReport>('/api/admin/dashboard/revenue-today', undefined, signal),
  revenue: (r: Range, signal?: AbortSignal) => api.get<RevenueReport>('/api/admin/insights/revenue', { ...r }, signal),
  bookings: (r: Range, signal?: AbortSignal) => api.get<BookingReport>('/api/admin/insights/bookings', { ...r }, signal),
  halls: (r: Range, signal?: AbortSignal) => api.get<HallReport>('/api/admin/insights/halls', { ...r }, signal),
  signups: (r: Range, signal?: AbortSignal) => api.get<SignupReport>('/api/admin/insights/signups', { ...r }, signal),
};

/** Today's revenue, re-read every 15 s and whenever the tab regains focus, so new payments show up. */
export function useRevenueToday() {
  return useQuery({
    queryKey: insightKey('revenue-today'),
    queryFn: ({ signal }) => insightsApi.revenueToday(signal),
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });
}

export function useRevenueReport(r: Range) {
  return useQuery({ queryKey: insightKey('revenue', r), queryFn: ({ signal }) => insightsApi.revenue(r, signal), placeholderData: keepPreviousData });
}

export function useBookingReport(r: Range) {
  return useQuery({ queryKey: insightKey('bookings', r), queryFn: ({ signal }) => insightsApi.bookings(r, signal), placeholderData: keepPreviousData });
}

export function useHallReport(r: Range) {
  return useQuery({ queryKey: insightKey('halls', r), queryFn: ({ signal }) => insightsApi.halls(r, signal), placeholderData: keepPreviousData });
}

export function useSignupReport(r: Range) {
  return useQuery({ queryKey: insightKey('signups', r), queryFn: ({ signal }) => insightsApi.signups(r, signal), placeholderData: keepPreviousData });
}
