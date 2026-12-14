import { useQueries, useQuery } from '@tanstack/react-query';
import { qk } from '@/lib/api/query-keys';
import { usersApi } from '@/features/users/api';
import { vendorsApi } from '@/features/vendors/api';
import type { Account, AdminUserDetail, Role } from '@/lib/api/types';

/** Someone a notification can be sent to. `id` is the auth account id (vendorId == account id for partners). */
export interface Person {
  id: number;
  name: string;
  role: Role;
  /** Phone or email, to tell people with the same name apart. */
  contact: string | null;
  avatarUrl?: string | null;
  /** Name still loading (students: resolved from their profile). */
  pending?: boolean;
}

const fullName = (first?: string | null, last?: string | null) => [first, last].filter(Boolean).join(' ').trim();

export function personFromDetail(d: AdminUserDetail): Person {
  const a = d.account;
  const name =
    fullName(d.profile?.firstName, d.profile?.lastName) ||
    d.vendor?.profile.businessName ||
    d.vendor?.profile.contactName ||
    a.email ||
    a.phone ||
    `Account #${a.id}`;
  return {
    id: a.id,
    name,
    role: a.role,
    contact: a.phone ?? a.email ?? null,
    avatarUrl: d.profile?.profileImageUrl ?? d.vendor?.profile.logoUrl ?? null,
  };
}

function personFromAccount(a: Account): Person {
  return { id: a.id, name: a.email ?? a.phone ?? `Account #${a.id}`, role: a.role, contact: a.phone ?? a.email ?? null, pending: true };
}

/** One person by account id (e.g. a recipient in the sent history, or ?to= in the composer). */
export function usePerson(id: number | null | undefined) {
  return useQuery({
    queryKey: qk.users.detail(id ?? -1),
    queryFn: ({ signal }) => usersApi.get(id!, signal),
    enabled: !!id,
    staleTime: 5 * 60_000,
    select: personFromDetail,
  });
}

/**
 * Directory search for the recipient picker.
 *  - Partners: the vendors API matches business/contact name, email or phone.
 *  - Students / admins: the accounts API matches email or phone only, so names are filled in from each
 *    account's profile (cached), and an empty search lists the newest accounts to browse.
 */
export function usePeopleSearch(term: string, kind: 'USER' | 'VENDOR' | 'ADMIN') {
  const search = term.trim() || undefined;

  const vendors = useQuery({
    queryKey: qk.vendors.list({ search, size: 12, picker: true }),
    queryFn: ({ signal }) => vendorsApi.list({ search, size: 12, sort: 'createdAt,desc' }, signal),
    enabled: kind === 'VENDOR',
    staleTime: 30_000,
  });

  const accounts = useQuery({
    queryKey: qk.users.list({ search, role: kind, size: 12, picker: true }),
    queryFn: ({ signal }) => usersApi.list({ search, role: kind, size: 12, sort: 'createdAt,desc' }, signal),
    enabled: kind !== 'VENDOR',
    staleTime: 30_000,
  });

  const accountRows = kind !== 'VENDOR' ? (accounts.data?.content ?? []) : [];
  const details = useQueries({
    queries: accountRows.map((a) => ({
      queryKey: qk.users.detail(a.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => usersApi.get(a.id, signal),
      staleTime: 5 * 60_000,
    })),
  });

  let people: Person[];
  if (kind === 'VENDOR') {
    people = (vendors.data?.content ?? []).map((v) => ({
      id: v.profile.vendorId,
      name: v.profile.businessName || v.profile.contactName || v.profile.email || `Partner #${v.profile.vendorId}`,
      role: 'VENDOR' as Role,
      contact: [v.profile.contactName && v.profile.businessName ? v.profile.contactName : null, v.profile.phone ?? v.profile.email]
        .filter(Boolean)
        .join(' · ') || null,
      avatarUrl: v.profile.logoUrl,
    }));
  } else {
    people = accountRows.map((a, i) => (details[i]?.data ? personFromDetail(details[i].data!) : personFromAccount(a)));
  }

  const q = kind === 'VENDOR' ? vendors : accounts;
  return { people, isLoading: q.isLoading, isFetching: q.isFetching, error: q.error, total: q.data?.totalElements ?? 0 };
}
