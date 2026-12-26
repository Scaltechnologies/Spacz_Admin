import {
  BadgeCheck,
  Bell,
  CalendarCheck,
  CircleUserRound,
  Inbox,
  Megaphone,
  School,
  Settings2,
  ShieldAlert,
  Sparkles,
  Tag,
  Upload,
  Wallet,
  Activity,
  type LucideIcon,
} from 'lucide-react';
import type { Tone } from '@/lib/status';
import type { Audience, InboxNotification, NotificationCategory, PushStatus } from './api';

export interface CategoryMeta {
  label: string;
  icon: LucideIcon;
  /** Tailwind classes for the icon tile. */
  tile: string;
}

export const CATEGORY_META: Record<NotificationCategory, CategoryMeta> = {
  ADMIN: { label: 'Admin alerts', icon: ShieldAlert, tile: 'bg-rose-500/12 text-rose-600 dark:text-rose-300' },
  REQUEST: { label: 'Requests', icon: Inbox, tile: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  APPROVAL: { label: 'Approvals', icon: BadgeCheck, tile: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300' },
  ACCOUNT: { label: 'Account status', icon: CircleUserRound, tile: 'bg-sky-500/12 text-sky-600 dark:text-sky-300' },
  ANNOUNCEMENT: { label: 'Announcements', icon: Megaphone, tile: 'bg-violet-500/12 text-violet-600 dark:text-violet-300' },
  OFFER: { label: 'Offers', icon: Tag, tile: 'bg-orange-500/12 text-orange-600 dark:text-orange-300' },
  BOOKING: { label: 'Bookings', icon: CalendarCheck, tile: 'bg-primary-soft text-primary' },
  ENROLLMENT: { label: 'Enrollments', icon: School, tile: 'bg-teal-500/12 text-teal-600 dark:text-teal-300' },
  PAYOUT: { label: 'Payouts', icon: Wallet, tile: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300' },
  UPLOAD: { label: 'Uploads', icon: Upload, tile: 'bg-teal-500/12 text-teal-600 dark:text-teal-300' },
  ACTIVITY: { label: 'Activity', icon: Activity, tile: 'bg-muted text-muted-foreground' },
  REGISTRATION: { label: 'Registrations', icon: Sparkles, tile: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300' },
  SYSTEM: { label: 'System', icon: Settings2, tile: 'bg-muted text-muted-foreground' },
};

export function categoryMeta(category: string | null | undefined): CategoryMeta {
  return CATEGORY_META[category as NotificationCategory] ?? { label: 'General', icon: Bell, tile: 'bg-muted text-muted-foreground' };
}

/** Categories an admin receives, for the inbox filter. */
export const ADMIN_INBOX_CATEGORIES: NotificationCategory[] = ['REQUEST', 'ADMIN', 'ACCOUNT', 'ANNOUNCEMENT', 'SYSTEM'];

/** Categories offered when composing, with what each is for. */
export const COMPOSE_CATEGORIES: { value: NotificationCategory; hint: string }[] = [
  { value: 'ANNOUNCEMENT', hint: 'News and general updates' },
  { value: 'OFFER', hint: 'Discounts and promotions' },
  { value: 'BOOKING', hint: 'About someone’s bookings' },
  { value: 'ACCOUNT', hint: 'About an account' },
  { value: 'PAYOUT', hint: 'Partner payouts' },
  { value: 'SYSTEM', hint: 'Maintenance and outages' },
];

export const AUDIENCE_LABEL: Record<Audience, string> = {
  USER: 'All students',
  VENDOR: 'All partners',
  ADMIN: 'All admins',
  ALL: 'Everyone',
};

export const PUSH_META: Record<PushStatus, { label: string; tone: Tone; hint: string }> = {
  SENT: { label: 'Pushed', tone: 'success', hint: 'Delivered to Firebase for at least one device' },
  PENDING: { label: 'Sending…', tone: 'info', hint: 'The push is being sent' },
  FAILED: { label: 'Push failed', tone: 'danger', hint: 'Firebase rejected every device' },
  NO_DEVICES: { label: 'No devices', tone: 'neutral', hint: 'Nobody in this audience has the app with push turned on. It is in their inbox.' },
  MUTED: { label: 'Muted', tone: 'neutral', hint: 'The recipient turned push off for this category. It is in their inbox.' },
  DISABLED: { label: 'Inbox only', tone: 'warning', hint: 'Push is not configured on the server. It is in the inbox.' },
  NOT_REQUESTED: { label: 'Inbox only', tone: 'neutral', hint: 'Sent without push' },
};

/** Where an admin inbox item opens in the console. */
export function adminHref(n: Pick<InboxNotification, 'data' | 'entityType' | 'entityId'>): string | null {
  const d = n.data ?? {};
  const id = n.entityId ?? (Number(d.vendorId || d.studyHallId || d.userId || d.bookingId) || null);
  switch (d.screen) {
    case 'admin-vendor':
      return id ? `/vendors/${id}` : '/vendors';
    case 'admin-studyhall':
      return id ? `/studyhalls/${id}` : '/studyhalls';
    case 'admin-refunds':
      return id ? `/refunds?open=${id}` : '/refunds';
  }
  if (!n.entityId) return null;
  switch (n.entityType) {
    case 'VENDOR':
      return `/vendors/${n.entityId}`;
    case 'STUDY_HALL':
      return `/studyhalls/${n.entityId}`;
    case 'USER':
    case 'USER_ACCOUNT':
    case 'ACCOUNT':
      return `/users/${n.entityId}`;
    case 'BOOKING':
      return `/bookings?open=${n.entityId}`;
    case 'REFUND':
      return `/refunds?open=${n.entityId}`;
    default:
      return null;
  }
}

/** Deep links the student and partner apps understand (backend docs/NOTIFICATIONS.md §3). */
export const SCREEN_OPTIONS: Record<'USER' | 'VENDOR', { value: string; label: string }[]> = {
  USER: [
    { value: 'explore', label: 'Explore study centres' },
    { value: 'offers', label: 'Offers' },
    { value: 'enrollments', label: 'My bookings' },
    { value: 'documents', label: 'Documents' },
    { value: 'profile', label: 'Profile' },
  ],
  VENDOR: [
    { value: 'vendor-profile', label: 'Partner profile' },
    { value: 'vendor-withdrawal', label: 'Wallet' },
    { value: 'vendor-pay-at-hall', label: 'Pay at Hall orders' },
  ],
};

export function dayBucket(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((start.getTime() - day.getTime()) / 86_400_000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return 'This week';
  return 'Earlier';
}
