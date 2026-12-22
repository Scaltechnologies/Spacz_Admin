import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { invalidateAll, toastError, toastSuccess } from '@/lib/api/mutations';
import { qk } from '@/lib/api/query-keys';
import { notificationKeys } from '@/features/notifications/api';

/**
 * Firebase settings (admin-service; see backend docs/FIREBASE.md):
 *  - project ID: auth-service checks Firebase Phone Auth tokens against it (OTP login, Forgot PIN);
 *  - client config: public values the apps start the Firebase SDK with;
 *  - service-account key: notification-service sends FCM pushes with it. Encrypted on the server, never returned.
 * Both services cache the settings for about 60 seconds, so changes apply within a minute, without a restart.
 */

export interface FirebaseConfig {
  /** False until the settings are saved for the first time. */
  configured: boolean;
  projectId: string | null;
  webApiKey: string | null;
  authDomain: string | null;
  storageBucket: string | null;
  messagingSenderId: string | null;
  webAppId: string | null;
  androidAppId: string | null;
  iosAppId: string | null;
  webVapidKey: string | null;
  serviceAccountConfigured: boolean;
  serviceAccountEmail: string | null;
  serviceAccountKeyIdMasked: string | null;
  phoneAuthEnabled: boolean;
  pushEnabled: boolean;
  warnings: string[];
  updatedBy: number | null;
  updatedAt: string | null;
}

export interface FirebaseClientFields {
  webApiKey: string;
  authDomain: string;
  storageBucket: string;
  messagingSenderId: string;
  webAppId: string;
  androidAppId: string;
  iosAppId: string;
  webVapidKey: string;
}

export interface FirebaseConfigUpdate extends FirebaseClientFields {
  projectId: string;
  /** Contents of the service-account JSON file. Blank keeps the stored key. */
  serviceAccountJson?: string;
  phoneAuthEnabled: boolean;
  pushEnabled: boolean;
}

/** What the apps see (public auth-service endpoint): proves auth-service picked the settings up. */
export interface FirebaseClientConfig {
  phoneAuthEnabled: boolean;
  projectId?: string;
}

export const firebaseKeys = {
  config: ['firebase', 'config'] as const,
  client: ['firebase', 'client-config'] as const,
};

export const firebaseApi = {
  get: (signal?: AbortSignal) => api.get<FirebaseConfig>('/api/admin/firebase', undefined, signal),
  save: (body: FirebaseConfigUpdate) =>
    api.put<FirebaseConfig>('/api/admin/firebase', {
      ...body,
      projectId: body.projectId.trim(),
      serviceAccountJson: body.serviceAccountJson?.trim() || null,
    }),
  removeKey: () => api.del<FirebaseConfig>('/api/admin/firebase/service-account'),
  clientConfig: (signal?: AbortSignal) => api.get<FirebaseClientConfig>('/api/auth/firebase/config', undefined, signal),
};

export function useFirebaseConfig() {
  return useQuery({ queryKey: firebaseKeys.config, queryFn: ({ signal }) => firebaseApi.get(signal) });
}

export function useFirebaseClientConfig() {
  return useQuery({ queryKey: firebaseKeys.client, queryFn: ({ signal }) => firebaseApi.clientConfig(signal), staleTime: 30_000 });
}

/** Status cards depend on service caches (~60 s); refresh them shortly after a change. */
function refreshStatusSoon(client: ReturnType<typeof useQueryClient>) {
  for (const delay of [5_000, 65_000]) {
    setTimeout(() => void invalidateAll(client, [firebaseKeys.client, notificationKeys.pushStatus]), delay);
  }
}

export function useSaveFirebaseConfig() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: firebaseApi.save,
    onSuccess: (saved) => {
      client.setQueryData(firebaseKeys.config, saved);
      toastSuccess('Firebase settings saved', 'OTP and push use them within a minute, without a restart.');
      refreshStatusSoon(client);
    },
    onError: (e) => toastError(e, 'Could not save the Firebase settings'),
    onSettled: () => invalidateAll(client, [firebaseKeys.config, qk.audit.all]),
  });
}

export function useRemoveFirebaseKey() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: firebaseApi.removeKey,
    onSuccess: (saved) => {
      client.setQueryData(firebaseKeys.config, saved);
      toastSuccess('Service-account key removed', 'Push notifications stop within a minute.');
      refreshStatusSoon(client);
    },
    onError: (e) => toastError(e, 'Could not remove the key'),
    onSettled: () => invalidateAll(client, [firebaseKeys.config, qk.audit.all]),
  });
}

// ---------------------------------------------------------------------------
// Client-side helpers (the server validates again)
// ---------------------------------------------------------------------------

export const PROJECT_ID_PATTERN = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

export interface ServiceAccountPreview {
  projectId: string;
  clientEmail: string;
  privateKeyId: string;
}

/** Reads a service-account JSON file the admin picked, to show what it is before saving. */
export function parseServiceAccount(text: string): { ok: true; key: ServiceAccountPreview } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }
  if (!data || typeof data !== 'object') return { ok: false, error: 'This file is not a JSON object.' };
  const o = data as Record<string, unknown>;
  if ('project_info' in o || 'client' in o) {
    return { ok: false, error: 'This is google-services.json (the app config), not a service-account key. Use Project settings → Service accounts → Generate new private key.' };
  }
  if (o.type !== 'service_account') {
    return { ok: false, error: 'This is not a service-account key ("type" must be "service_account").' };
  }
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string).trim() : '');
  if (!str('project_id') || !str('client_email') || !str('private_key_id')) {
    return { ok: false, error: 'The key is missing project_id, client_email or private_key_id.' };
  }
  if (!str('private_key').includes('PRIVATE KEY')) return { ok: false, error: 'The key has no valid private_key.' };
  return { ok: true, key: { projectId: str('project_id'), clientEmail: str('client_email'), privateKeyId: str('private_key_id') } };
}

/**
 * Pulls values out of the snippet the Firebase console shows for a web app
 * (`const firebaseConfig = { apiKey: "...", ... }`), or plain JSON. Unknown keys are ignored.
 */
export function parseFirebaseSnippet(text: string): Partial<FirebaseClientFields> & { projectId?: string } {
  const pick = (key: string) => {
    const m = text.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
    return m?.[1]?.trim();
  };
  const out: Partial<FirebaseClientFields> & { projectId?: string } = {};
  const map: [string, keyof FirebaseClientFields | 'projectId'][] = [
    ['apiKey', 'webApiKey'],
    ['authDomain', 'authDomain'],
    ['projectId', 'projectId'],
    ['storageBucket', 'storageBucket'],
    ['messagingSenderId', 'messagingSenderId'],
    ['appId', 'webAppId'],
  ];
  for (const [from, to] of map) {
    const v = pick(from);
    if (v) out[to] = v;
  }
  return out;
}

/** Firebase app IDs look like 1:123456789012:android:abc123; the middle part is the sender ID. */
export function appIdPlatformMismatch(appId: string, platform: 'web' | 'android' | 'ios'): string | null {
  const v = appId.trim();
  if (!v) return null;
  const m = v.match(/^1:\d+:(web|android|ios):[0-9a-f]+$/i);
  if (!m) return 'App IDs look like 1:123456789012:' + platform + ':abc123.';
  if (m[1].toLowerCase() !== platform) return `This is a ${m[1]} app ID.`;
  return null;
}
