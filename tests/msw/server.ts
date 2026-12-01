import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { API, adminAccount, auditLog, dashboard, page } from '../fixtures';

/** Baseline handlers; tests override with server.use(...). */
export const handlers = [
  http.get(`${API}/api/admin/dashboard`, () => HttpResponse.json(dashboard)),
  http.get(`${API}/api/admin/me`, () =>
    HttpResponse.json({
      id: 1,
      adminUserId: 1,
      fullName: 'Priya Sharma',
      email: null,
      phone: null,
      title: 'Operations',
      lastSeenAt: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }),
  ),
  http.get(`${API}/api/auth/me`, () => HttpResponse.json(adminAccount)),
  http.get(`${API}/api/admin/audit-logs`, () => HttpResponse.json(page([auditLog(1)]))),
  http.post(`${API}/api/auth/logout`, () => new HttpResponse(null, { status: 204 })),
  // Added with the payments / names / notifications screens; tests override as needed.
  http.get(`${API}/api/admin/users/summaries`, () => HttpResponse.json([])),
  http.get(`${API}/api/admin/bookings/:id/payments`, () => HttpResponse.json([])),
  http.get(`${API}/api/admin/bookings/:id/history`, () => apiError(404, 'NOT_FOUND', 'No history')),
  http.get(`${API}/api/notifications/inbox/unread-count`, () => HttpResponse.json({ unread: 0 })),
  http.get(`${API}/api/admin/transactions/summary`, () =>
    HttpResponse.json({ from: null, to: null, currency: 'INR', paymentCount: 0, collected: 0, refundCount: 0, refunded: 0, refundPending: 0, net: 0, collectedByMethod: {} }),
  ),
  http.get(`${API}/api/admin/transactions`, () => HttpResponse.json(page([]))),
  http.get(`${API}/api/studyhalls/:id/layout`, () => HttpResponse.json({ studyHallId: 0, startDate: '2026-01-01', endDate: '2026-01-01', floors: [] })),
  http.get(`${API}/api/bookings/:id`, () => apiError(404, 'NOT_FOUND', 'Booking not found')),
];

export const server = setupServer(...handlers);

export function apiError(status: number, error: string, message: string, extra: Record<string, unknown> = {}) {
  return HttpResponse.json({ timestamp: '2026-10-18T00:00:00Z', status, error, message, path: '/', correlationId: 'corr-test', ...extra }, { status });
}
