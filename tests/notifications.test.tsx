import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from './msw/server';
import { API, page, studentAccount } from './fixtures';
import { renderRoute, signInAsAdmin } from './render';
import SendNotificationPage from '@/features/notifications/SendNotificationPage';
import NotificationsPage from '@/features/notifications/NotificationsPage';

const ravi = { account: studentAccount, profile: { firstName: 'Ravi', lastName: 'Kumar' }, programs: [], enrollments: [] };

function baseHandlers() {
  server.use(
    http.get(`${API}/api/notifications/admin/push-status`, () => HttpResponse.json({ provider: 'FCM', devices: { USER: 12, VENDOR: 3, ADMIN: 1 } })),
    http.get(`${API}/api/notifications/inbox/unread-count`, () => HttpResponse.json({ unread: 0 })),
    http.get(`${API}/api/admin/users/7`, () => HttpResponse.json(ravi)),
    http.get(`${API}/api/admin/users`, () => HttpResponse.json(page([studentAccount]))),
    http.get(`${API}/api/admin/vendors`, () => HttpResponse.json(page([]))),
  );
}

describe('Send notification', () => {
  it('sends a targeted notification to a person picked by name', async () => {
    signInAsAdmin();
    baseHandlers();
    let sent: Record<string, unknown> | null = null;
    server.use(
      http.post(`${API}/api/notifications/admin/send`, async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json([{ id: 1 }]);
      }),
    );
    renderRoute(<SendNotificationPage />, { path: '/notifications/send', route: '/notifications/send?to=7' });

    expect(await screen.findByRole('button', { name: 'Remove Ravi Kumar' })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/^Title/), 'Hall closed tomorrow');
    await user.type(screen.getByLabelText(/^Message/), 'Sunrise hall is closed for maintenance.');
    await user.click(screen.getByRole('button', { name: /Review and send/ }));
    expect(await screen.findByText('Send this notification?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Send now/ }));

    await waitFor(() => expect(sent).not.toBeNull());
    expect(sent).toMatchObject({ userIds: [7], title: 'Hall closed tomorrow', body: 'Sunrise hall is closed for maintenance.', push: true });
    expect(sent).not.toHaveProperty('audience');
  });

  it('blocks sending without a title and message', async () => {
    signInAsAdmin();
    baseHandlers();
    renderRoute(<SendNotificationPage />, { path: '/notifications/send', route: '/notifications/send?audience=USER' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Review and send/ }));
    expect(screen.queryByText('Send this notification?')).not.toBeInTheDocument();
  });
});

describe('Notifications inbox', () => {
  it('lists inbox items and marks all read', async () => {
    signInAsAdmin();
    baseHandlers();
    let readAll = false;
    server.use(
      http.get(`${API}/api/notifications/inbox/unread-count`, () => HttpResponse.json({ unread: readAll ? 0 : 1 })),
      http.get(`${API}/api/notifications/inbox`, () =>
        HttpResponse.json(
          page([
            {
              id: 5,
              category: 'APPROVAL',
              title: 'New partner awaiting approval',
              body: 'Sunrise Study Hall signed up.',
              imageUrl: null,
              data: { screen: 'admin-vendor', vendorId: '42' },
              entityType: 'VENDOR',
              entityId: '42',
              read: readAll,
              readAt: null,
              createdAt: new Date().toISOString(),
            },
          ]),
        ),
      ),
      http.post(`${API}/api/notifications/inbox/read-all`, () => {
        readAll = true;
        return HttpResponse.json({ updated: 1 });
      }),
      http.get(`${API}/api/notifications/admin/sent`, () => HttpResponse.json(page([]))),
    );
    renderRoute(<NotificationsPage />, { path: '/notifications' });
    expect(await screen.findByText('New partner awaiting approval')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Mark all read/i }));
    await waitFor(() => expect(readAll).toBe(true));
  });
});
