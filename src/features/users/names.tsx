import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '@/lib/api/client';
import { isApiError } from '@/lib/api/errors';
import type { UserSummary } from '@/lib/api/types';
import { cn, displayName } from '@/lib/utils';

const MAX_IDS = 100;

/**
 * Student names for the given user IDs, from GET /api/admin/users/summaries (max 100 per call).
 * IDs without a student profile (vendors, admins) are simply absent. On a backend that does not have
 * the endpoint yet (404/405) the map stays empty and callers fall back to showing the ID.
 */
export function useUserNames(ids: (number | null | undefined)[]) {
  const unique = [...new Set(ids.filter((id): id is number => typeof id === 'number' && id > 0))].sort((a, b) => a - b).slice(0, MAX_IDS);
  const query = useQuery({
    queryKey: ['user-names', unique],
    enabled: unique.length > 0,
    staleTime: 5 * 60_000,
    retry: (count, e) => !(isApiError(e) && [400, 403, 404, 405, 422].includes(e.status)) && count < 1,
    queryFn: async ({ signal }) => {
      try {
        return await api.get<UserSummary[]>('/api/admin/users/summaries', { ids: unique.join(',') }, signal);
      } catch (e) {
        if (isApiError(e) && (e.status === 404 || e.status === 405)) return [] as UserSummary[];
        throw e;
      }
    },
  });
  const map = new Map<number, UserSummary>();
  for (const s of query.data ?? []) map.set(s.userId, s);
  return { names: map, isLoading: query.isLoading };
}

export function summaryName(s: UserSummary | undefined): string | null {
  if (!s) return null;
  const full = [s.firstName, s.lastName].filter(Boolean).join(' ').trim();
  return full || null;
}

/** Student name linking to the user page; falls back to "#id" while loading or when unknown. */
export function StudentName({
  userId,
  summary,
  showContact,
  className,
}: {
  userId: number | null | undefined;
  summary: UserSummary | undefined;
  showContact?: boolean;
  className?: string;
}) {
  if (!userId) return <span className="text-muted-foreground">—</span>;
  const name = summaryName(summary);
  const contact = summary ? (summary.phone ?? summary.email) : null;
  return (
    <span className={cn('min-w-0', className)}>
      <Link to={`/users/${userId}`} onClick={(e) => e.stopPropagation()} className="block max-w-48 truncate font-medium hover:text-primary hover:underline">
        {name ?? (summary ? displayName(summary) : <span className="font-mono text-[12.5px] font-normal">#{userId}</span>)}
      </Link>
      {showContact && (name || summary) && (
        <span className="block truncate text-xs text-muted-foreground">
          {contact ? `${contact} · ` : ''}#{userId}
        </span>
      )}
    </span>
  );
}
