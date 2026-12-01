import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { qk } from '@/lib/api/query-keys';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import type {
  AdminNotification,
  InboxNotification,
  Offer,
  OfferInput,
  PageResponse,
  PlatformUpdate,
  PlatformUpdateInput,
  PushStatusInfo,
  SendNotificationInput,
} from '@/lib/api/types';

interface Paging {
  page?: number;
  size?: number;
  sort?: string;
}

// ---------------------------------------------------------------------------
// Offers: /api/admin/offers (live ones also appear in the student app and apply to booking prices)
// ---------------------------------------------------------------------------
export const offersApi = {
  list: (p: Paging, signal?: AbortSignal) => api.get<PageResponse<Offer>>('/api/admin/offers', { ...p }, signal),
  create: (body: OfferInput) => api.post<Offer>('/api/admin/offers', body),
  update: (id: number, body: OfferInput) => api.put<Offer>(`/api/admin/offers/${id}`, body),
  setActive: (id: number, active: boolean) => api.patch<Offer>(`/api/admin/offers/${id}/status`, { active }),
  archive: (id: number) => api.del(`/api/admin/offers/${id}`),
};

const offerKeys = [qk.offers.all, qk.audit.all];

export function useOffers(p: Paging) {
  return useQuery({ queryKey: qk.offers.list(p), queryFn: ({ signal }) => offersApi.list(p, signal), placeholderData: keepPreviousData });
}

export function useSaveOffer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; body: OfferInput }) => (v.id ? offersApi.update(v.id, v.body) : offersApi.create(v.body)),
    onSuccess: (o, v) => toastSuccess(v.id ? `“${o.title}” updated` : `“${o.title}” created`, o.live ? 'It is live in the student app now.' : undefined),
    onSettled: () => invalidateAll(client, offerKeys),
  });
}

export function useSetOfferActive() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (o: Offer) => offersApi.setActive(o.id, !o.active),
    onSuccess: (o) => toastSuccess(`“${o.title}” ${o.active ? 'enabled' : 'disabled'}`),
    onError: (e, o) => toastError(e, `Could not ${o.active ? 'disable' : 'enable'} “${o.title}”`),
    onSettled: () => invalidateAll(client, offerKeys),
  });
}

export function useArchiveOffer() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (o: Offer) => offersApi.archive(o.id),
    onSuccess: (_r, o) => toastSuccess(`“${o.title}” archived`, 'It no longer appears anywhere.'),
    onError: (e, o) => toastError(e, `Could not archive “${o.title}”`),
    onSettled: () => invalidateAll(client, offerKeys),
  });
}

// ---------------------------------------------------------------------------
// Platform updates: /api/admin/updates (student app → Notifications → Updates)
// ---------------------------------------------------------------------------
export const updatesApi = {
  list: (p: Paging, signal?: AbortSignal) => api.get<PageResponse<PlatformUpdate>>('/api/admin/updates', { ...p }, signal),
  create: (body: PlatformUpdateInput) => api.post<PlatformUpdate>('/api/admin/updates', body),
  update: (id: number, body: PlatformUpdateInput) => api.put<PlatformUpdate>(`/api/admin/updates/${id}`, body),
  setPublished: (id: number, published: boolean) => api.patch<PlatformUpdate>(`/api/admin/updates/${id}/status`, { active: published }),
  archive: (id: number) => api.del(`/api/admin/updates/${id}`),
};

const updateKeys = [qk.updates.all, qk.audit.all];

export function useUpdates(p: Paging) {
  return useQuery({ queryKey: qk.updates.list(p), queryFn: ({ signal }) => updatesApi.list(p, signal), placeholderData: keepPreviousData });
}

export function useSaveUpdate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: number; body: PlatformUpdateInput }) => (v.id ? updatesApi.update(v.id, v.body) : updatesApi.create(v.body)),
    onSuccess: (u, v) => toastSuccess(v.id ? `“${u.title}” updated` : `“${u.title}” created`, u.published ? 'Published to the student app.' : 'Saved as a draft.'),
    onSettled: () => invalidateAll(client, updateKeys),
  });
}

export function useSetUpdatePublished() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (u: PlatformUpdate) => updatesApi.setPublished(u.id, !u.published),
    onSuccess: (u) => toastSuccess(`“${u.title}” ${u.published ? 'published' : 'unpublished'}`),
    onError: (e, u) => toastError(e, `Could not ${u.published ? 'unpublish' : 'publish'} “${u.title}”`),
    onSettled: () => invalidateAll(client, updateKeys),
  });
}

export function useArchiveUpdate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (u: PlatformUpdate) => updatesApi.archive(u.id),
    onSuccess: (_r, u) => toastSuccess(`“${u.title}” archived`),
    onError: (e, u) => toastError(e, `Could not archive “${u.title}”`),
    onSettled: () => invalidateAll(client, updateKeys),
  });
}

// ---------------------------------------------------------------------------
// Announcements: notification-service /api/notifications/admin/** (ADMIN only)
// ---------------------------------------------------------------------------
export const announcementsApi = {
  send: (body: SendNotificationInput) => api.post<AdminNotification[]>('/api/notifications/admin/send', body),
  sent: (p: Paging, signal?: AbortSignal) => api.get<PageResponse<AdminNotification>>('/api/notifications/admin/sent', { ...p }, signal),
  pushStatus: (signal?: AbortSignal) => api.get<PushStatusInfo>('/api/notifications/admin/push-status', undefined, signal),
};

export function useSentAnnouncements(p: Paging) {
  return useQuery({ queryKey: qk.notifications.sent(p), queryFn: ({ signal }) => announcementsApi.sent(p, signal), placeholderData: keepPreviousData });
}

export function usePushStatus() {
  return useQuery({ queryKey: qk.notifications.pushStatus, queryFn: ({ signal }) => announcementsApi.pushStatus(signal), staleTime: 60_000 });
}

export function useSendAnnouncement() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: SendNotificationInput) => announcementsApi.send(body),
    onSuccess: (r) => toastSuccess('Announcement sent', r.length > 1 ? `Delivered to ${r.length} accounts.` : 'Delivered to the in-app inbox.'),
    onSettled: () => invalidateAll(client, [qk.notifications.all]),
  });
}

// ---------------------------------------------------------------------------
// The signed-in admin's own inbox (bell in the header)
// ---------------------------------------------------------------------------
export const inboxApi = {
  list: (p: Paging & { unreadOnly?: boolean }, signal?: AbortSignal) =>
    api.get<PageResponse<InboxNotification>>('/api/notifications/inbox', { ...p }, signal),
  unreadCount: (signal?: AbortSignal) => api.get<{ unread: number }>('/api/notifications/inbox/unread-count', undefined, signal),
  markRead: (id: number) => api.post<InboxNotification>(`/api/notifications/inbox/${id}/read`),
  markAllRead: () => api.post<Record<string, number>>('/api/notifications/inbox/read-all'),
};

export function useUnreadCount() {
  return useQuery({
    queryKey: qk.notifications.unread,
    queryFn: ({ signal }) => inboxApi.unreadCount(signal),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export function useInbox(enabled: boolean) {
  const p = { page: 0, size: 15 };
  return useQuery({ queryKey: qk.notifications.inbox(p), queryFn: ({ signal }) => inboxApi.list(p, signal), enabled });
}

export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number | 'all'): Promise<void> => {
      if (id === 'all') await inboxApi.markAllRead();
      else await inboxApi.markRead(id);
    },
    onError: (e) => toastError(e, 'Could not update notifications'),
    onSettled: () => invalidateAll(client, [qk.notifications.all]),
  });
}
