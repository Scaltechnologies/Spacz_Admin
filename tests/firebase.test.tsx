import { describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server, apiError } from './msw/server';
import { API } from './fixtures';
import { renderRoute, signInAsAdmin } from './render';
import FirebaseSettingsPage from '@/features/firebase/FirebaseSettingsPage';
import { appIdPlatformMismatch, parseFirebaseSnippet, parseServiceAccount } from '@/features/firebase/api';

const KEY = JSON.stringify({
  type: 'service_account',
  project_id: 'spacz-app',
  private_key_id: 'abcdef1234',
  private_key: '-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n',
  client_email: 'firebase-adminsdk@spacz-app.iam.gserviceaccount.com',
});

const notConfigured = {
  configured: false,
  projectId: null,
  webApiKey: null,
  authDomain: null,
  storageBucket: null,
  messagingSenderId: null,
  webAppId: null,
  androidAppId: null,
  iosAppId: null,
  webVapidKey: null,
  serviceAccountConfigured: false,
  serviceAccountEmail: null,
  serviceAccountKeyIdMasked: null,
  phoneAuthEnabled: false,
  pushEnabled: false,
  warnings: [],
  updatedBy: null,
  updatedAt: null,
};

const saved = {
  ...notConfigured,
  configured: true,
  projectId: 'spacz-app',
  webApiKey: 'AIzaKey',
  androidAppId: '1:1234:android:ab12',
  serviceAccountConfigured: true,
  serviceAccountEmail: 'firebase-adminsdk@spacz-app.iam.gserviceaccount.com',
  serviceAccountKeyIdMasked: '••••••1234',
  phoneAuthEnabled: true,
  pushEnabled: true,
  updatedBy: 1,
  updatedAt: '2026-12-22T10:00:00Z',
};

function statusHandlers(live: boolean) {
  server.use(
    http.get(`${API}/api/auth/firebase/config`, () => HttpResponse.json(live ? { phoneAuthEnabled: true, projectId: 'spacz-app' } : { phoneAuthEnabled: false })),
    http.get(`${API}/api/notifications/admin/push-status`, () =>
      HttpResponse.json(
        live
          ? { provider: 'FCM', projectId: 'spacz-app', credentialsSource: 'ADMIN_PANEL', devices: { USER: 12, VENDOR: 3 } }
          : { provider: 'DISABLED', credentialsSource: 'NONE', devices: {} },
      ),
    ),
  );
}

describe('Firebase settings page', () => {
  it('connects Firebase for the first time: project from the key, config from the console snippet', async () => {
    signInAsAdmin();
    statusHandlers(false);
    let body: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API}/api/admin/firebase`, () => HttpResponse.json(body ? saved : notConfigured)),
      http.put(`${API}/api/admin/firebase`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(saved);
      }),
    );
    renderRoute(<FirebaseSettingsPage />, { path: '/firebase' });

    expect(await screen.findByText('Connect Firebase')).toBeInTheDocument();
    expect(screen.getAllByText('Off')).not.toHaveLength(0);

    const user = userEvent.setup();
    // Paste the console snippet: fills the client fields.
    await user.click(screen.getByRole('button', { name: /Paste from console/ }));
    fireEvent.change(screen.getByLabelText('Firebase config snippet'), {
      target: { value: 'const firebaseConfig = { apiKey: "AIzaKey", authDomain: "spacz-app.firebaseapp.com", messagingSenderId: "1234", appId: "1:1234:web:ab12" };' },
    });
    await user.click(screen.getByRole('button', { name: 'Fill fields' }));
    expect(screen.getByLabelText('Web API key')).toHaveValue('AIzaKey');
    expect(screen.getByLabelText('Web app ID')).toHaveValue('1:1234:web:ab12');

    // Upload the key: shows what it is and fills the project ID.
    const file = new File([KEY], 'spacz-app-firebase-adminsdk.json', { type: 'application/json' });
    await user.upload(screen.getByLabelText('Service-account key file'), file);
    expect(await screen.findByText(/is ready to save/)).toBeInTheDocument();
    expect(screen.getByLabelText('Project ID')).toHaveValue('spacz-app');

    await user.click(screen.getByRole('button', { name: /Save and connect/ }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      projectId: 'spacz-app',
      webApiKey: 'AIzaKey',
      webAppId: '1:1234:web:ab12',
      phoneAuthEnabled: true,
      pushEnabled: true,
    });
    expect(String(body!.serviceAccountJson)).toContain('service_account');
  });

  it('shows the saved key without its secret and keeps it when saving other changes', async () => {
    signInAsAdmin();
    statusHandlers(true);
    let body: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API}/api/admin/firebase`, () => HttpResponse.json(saved)),
      http.put(`${API}/api/admin/firebase`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...saved, iosAppId: body.iosAppId, updatedAt: '2026-12-22T11:00:00Z' });
      }),
    );
    renderRoute(<FirebaseSettingsPage />, { path: '/firebase' });

    expect(await screen.findByText('firebase-adminsdk@spacz-app.iam.gserviceaccount.com')).toBeInTheDocument();
    expect(screen.getByText(/••••••1234/)).toBeInTheDocument();
    expect(await screen.findByText('Available')).toBeInTheDocument();
    expect(await screen.findByText('Live')).toBeInTheDocument();
    expect(screen.getByText('USER: 12 devices')).toBeInTheDocument();

    const save = screen.getByRole('button', { name: /Save changes/ });
    expect(save).toBeDisabled();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('iOS app ID'), '1:1234:ios:cd34');
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({ projectId: 'spacz-app', iosAppId: '1:1234:ios:cd34', serviceAccountJson: null });
  });

  it('asks before switching phone OTP off', async () => {
    signInAsAdmin();
    statusHandlers(true);
    let body: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API}/api/admin/firebase`, () => HttpResponse.json(saved)),
      http.put(`${API}/api/admin/firebase`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...saved, phoneAuthEnabled: false, updatedAt: '2026-12-22T12:00:00Z' });
      }),
    );
    renderRoute(<FirebaseSettingsPage />, { path: '/firebase' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'Phone OTP' }));
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    expect(await screen.findByText('Turn off phone OTP?')).toBeInTheDocument();
    expect(body).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await waitFor(() => expect(body).toMatchObject({ phoneAuthEnabled: false, pushEnabled: true }));
  });

  it('refuses the wrong file and a key of another project before sending anything', async () => {
    signInAsAdmin();
    statusHandlers(true);
    let calls = 0;
    server.use(
      http.get(`${API}/api/admin/firebase`, () => HttpResponse.json(saved)),
      http.put(`${API}/api/admin/firebase`, () => {
        calls++;
        return apiError(422, 'FIREBASE_KEY_INVALID', 'bad');
      }),
    );
    renderRoute(<FirebaseSettingsPage />, { path: '/firebase' });
    const user = userEvent.setup();
    const upload = await screen.findByLabelText('Service-account key file');

    await user.upload(upload, new File(['{"project_info":{"project_id":"spacz-app"}}'], 'google-services.json', { type: 'application/json' }));
    expect(await screen.findByText(/This is google-services.json/)).toBeInTheDocument();

    await user.upload(upload, new File([KEY.replaceAll('spacz-app', 'other-app')], 'key.json', { type: 'application/json' }));
    await user.click(screen.getByRole('button', { name: /Save changes/ }));
    expect(await screen.findByText(/belongs to project “other-app”/)).toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('removes the key after confirmation', async () => {
    signInAsAdmin();
    statusHandlers(true);
    let removed = false;
    const withoutKey = { ...saved, serviceAccountConfigured: false, serviceAccountEmail: null, serviceAccountKeyIdMasked: null, updatedAt: '2026-12-22T13:00:00Z' };
    server.use(
      http.get(`${API}/api/admin/firebase`, () => HttpResponse.json(removed ? withoutKey : saved)),
      http.delete(`${API}/api/admin/firebase/service-account`, () => {
        removed = true;
        return HttpResponse.json(withoutKey);
      }),
    );
    renderRoute(<FirebaseSettingsPage />, { path: '/firebase' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Remove key/ }));
    expect(await screen.findByText('Remove the service-account key?')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Remove key' }).at(-1)!);
    await waitFor(() => expect(removed).toBe(true));
    expect(await screen.findByText('Not uploaded')).toBeInTheDocument();
  });
});

describe('Firebase helpers', () => {
  it('reads service-account keys and rejects look-alikes', () => {
    expect(parseServiceAccount(KEY)).toMatchObject({ ok: true, key: { projectId: 'spacz-app' } });
    expect(parseServiceAccount('nope')).toMatchObject({ ok: false });
    expect(parseServiceAccount('{"type":"authorized_user"}')).toMatchObject({ ok: false });
  });

  it('extracts values from the console snippet and JSON', () => {
    expect(parseFirebaseSnippet('{"apiKey":"A","projectId":"p-1234","appId":"1:2:web:3"}')).toEqual({ webApiKey: 'A', projectId: 'p-1234', webAppId: '1:2:web:3' });
    expect(parseFirebaseSnippet("const c = { apiKey: 'B', storageBucket: 'b.appspot.com' }")).toEqual({ webApiKey: 'B', storageBucket: 'b.appspot.com' });
    expect(parseFirebaseSnippet('nothing here')).toEqual({});
  });

  it('flags app IDs of the wrong platform', () => {
    expect(appIdPlatformMismatch('1:1234:android:ab12', 'android')).toBeNull();
    expect(appIdPlatformMismatch('1:1234:ios:ab12', 'android')).toBe('This is a ios app ID.');
    expect(appIdPlatformMismatch('garbage', 'web')).toContain('1:123456789012:web');
    expect(appIdPlatformMismatch('', 'web')).toBeNull();
  });
});
