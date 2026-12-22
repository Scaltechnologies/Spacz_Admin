import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import type { PageResponse } from '@/lib/api/types';

/**
 * notification-service through the gateway (backend docs/NOTIFICATIONS.md):
 *  - /api/notifications/inbox…   the signed-in admin's own inbox (admin broadcasts are shared, read state per admin)
 *  - /api/notifications/admin/…  send to an audience or to chosen accounts, sent history, push status
 * Never call the bare GET /api/notifications: that is admin-service's student offers feed.
 */

export type NotificationCategory =
  | 'REGISTRATION'
  | 'ACCOUNT'
  | 'APPROVAL'
  | 'REQUEST'
  | 'BOOKING'
  | 'ENROLLMENT'
  | 'UPLOAD'
  | 'PAYOUT'
  | 'OFFER'
  | 'ANNOUNCEMENT'
  | 'ACTIVITY'
  | 'ADMIN'
  | 'SYSTEM';

export type Audience = 'USER' | 'VENDOR' | 'ADMIN' | 'ALL';

export type PushStatus = 'NOT_REQUESTED' | 'PENDING' | 'SENT' | 'FAILED' | 'NO_DEVICES' | 'MUTED' | 'DISABLED';

export interface InboxNotification {
  id: number;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  imageUrl: string | null;
  entityType: string | null;
  entityId: number | null;
  data: Record<string, string> | null;
  broadcast: boolean;
  read: boolean;
  createdAt: string;
}

export interface SentNotification {
  id: number;
  /** Set for a personal notification; null for a broadcast. */
  recipientUserId: number | null;
  audience: Audience;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  imageUrl: string | null;
  data: Record<string, string> | null;
  sourceService: string | null;
  createdBy: number | null;
  pushStatus: PushStatus;
  pushSuccess: number;
  pushFailure: number;
  pushedAt: string | null;
  createdAt: string;
}

export interface SendNotificationInput {
  audience?: Audience;
  userIds?: number[];
  category: NotificationCategory;
  title: string;
  body: string;
  imageUrl?: string;
  data?: Record<string, string>;
  push: boolean;
  highPriority: boolean;
}

export interface PushStatusResponse {
  provider: 'FCM' | 'DISABLED' | string;
  devices: Record<string, number>;
  /** Firebase project the pushes go through; absent when push is off. */
  projectId?: string | null;
  /** Where the key comes from: the admin panel, the server's environment fallback, or nowhere. */
  credentialsSource?: 'ADMIN_PANEL' | 'ENVIRONMENT' | 'NONE' | string;
}

const BASE = '/api/notifications';

export const notificationKeys = {
  all: ['notifications'] as const,
  unread: ['notifications', 'unread'] as const,
  inbox: (p: object) => ['notifications', 'inbox', p] as const,
  sent: (p: object) => ['notifications', 'sent', p] as const,
  pushStatus: ['notifications', 'push-status'] as const,
};

export const notificationsApi = {
  inbox: (p: { category?: NotificationCategory; unreadOnly?: boolean; page?: number; size?: number }, signal?: AbortSignal) =>
    api.get<PageResponse<InboxNotification>>(`${BASE}/inbox`, { ...p, unreadOnly: p.unreadOnly || undefined }, signal),
  unreadCount: (signal?: AbortSignal) => api.get<{ unread: number }>(`${BASE}/inbox/unread-count`, undefined, signal).then((r) => r.unread ?? 0),
  markRead: (id: number) => api.post<InboxNotification>(`${BASE}/inbox/${id}/read`),
  markAllRead: () => api.post<{ updated: number }>(`${BASE}/inbox/read-all`),
  remove: (id: number) => api.del(`${BASE}/inbox/${id}`),
  send: (body: SendNotificationInput) => api.post<SentNotification[]>(`${BASE}/admin/send`, body),
  sent: (p: { page?: number; size?: number }, signal?: AbortSignal) =>
    api.get<PageResponse<SentNotification>>(`${BASE}/admin/sent`, { ...p, sort: 'createdAt,desc' }, signal),
  pushStatus: (signal?: AbortSignal) => api.get<PushStatusResponse>(`${BASE}/admin/push-status`, undefined, signal),
};

/** Bell badge: polled every 30 s and on window focus (the admin panel has no web push yet). */
export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unread,
    queryFn: ({ signal }) => notificationsApi.unreadCount(signal),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useInbox(p: { category?: NotificationCategory; unreadOnly?: boolean; page?: number; size?: number }, opts?: { enabled?: boolean }) {
  return useQuery({
    queryKey: notificationKeys.inbox(p),
    queryFn: ({ signal }) => notificationsApi.inbox(p, signal),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    enabled: opts?.enabled ?? true,
  });
}

function useInboxInvalidation() {
  const client = useQueryClient();
  return () => invalidateAll(client, [notificationKeys.unread, ['notifications', 'inbox']]);
}

export function useMarkRead() {
  const client = useQueryClient();
  const invalidate = useInboxInvalidation();
  return useMutation({
    mutationFn: notificationsApi.markRead,
    onMutate: () => client.setQueryData<number>(notificationKeys.unread, (n) => Math.max(0, (n ?? 1) - 1)),
    onSettled: invalidate,
  });
}

export function useMarkAllRead() {
  const client = useQueryClient();
  const invalidate = useInboxInvalidation();
  return useMutation({
    mutationFn: notificationsApi.markAllRead,
    onMutate: () => client.setQueryData(notificationKeys.unread, 0),
    onSuccess: (r) => toastSuccess(r.updated ? `Marked ${r.updated} as read` : 'Everything was already read'),
    onError: (e) => toastError(e, 'Could not mark all as read'),
    onSettled: invalidate,
  });
}

export function useDeleteNotification() {
  const invalidate = useInboxInvalidation();
  return useMutation({
    mutationFn: notificationsApi.remove,
    onError: (e) => toastError(e, 'Could not delete the notification'),
    onSettled: invalidate,
  });
}

export function useSendNotification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: notificationsApi.send,
    onError: (e) => toastError(e, 'Could not send the notification'),
    onSettled: () => invalidateAll(client, [['notifications', 'sent'], notificationKeys.unread, ['notifications', 'inbox']]),
  });
}

export function useSentNotifications(p: { page: number; size: number }) {
  return useQuery({
    queryKey: notificationKeys.sent(p),
    queryFn: ({ signal }) => notificationsApi.sent(p, signal),
    placeholderData: keepPreviousData,
    // Push results arrive a moment after sending.
    refetchInterval: (q) => (q.state.data?.content.some((n) => n.pushStatus === 'PENDING') ? 3000 : false),
  });
}

export function usePushStatus() {
  return useQuery({ queryKey: notificationKeys.pushStatus, queryFn: ({ signal }) => notificationsApi.pushStatus(signal), staleTime: 60_000 });
}
