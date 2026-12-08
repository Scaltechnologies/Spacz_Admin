import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useHalls } from '@/features/studyhalls/api';
import { useUsers } from '@/features/users/api';
import { useVendors } from '@/features/vendors/api';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

export type TargetKind = 'STUDY_HALLS' | 'USERS' | 'VENDORS';

interface Option {
  id: number;
  label: string;
  sub?: string;
}

const PLACEHOLDER: Record<TargetKind, string> = {
  STUDY_HALLS: 'Search study halls by name or city',
  USERS: 'Search students by name, email or phone',
  VENDORS: 'Search vendors by business or contact name',
};

function useDebounced(value: string, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Search live records and pick several (study halls, students or vendors). Labels of picked items are remembered. */
export function TargetPicker({
  kind,
  value,
  onChange,
  disabled,
  id,
  knownLabels,
}: {
  /** Names for IDs already picked before this picker mounted (otherwise shown as #id until searched). */
  knownLabels?: Record<number, string>;
  kind: TargetKind;
  value: number[];
  onChange: (ids: number[]) => void;
  disabled?: boolean;
  id?: string;
}) {
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim()) || undefined;
  const [labels, setLabels] = useState<Record<string, Option>>({});
  const halls = useHalls({ search, size: 8 }, { enabled: kind === 'STUDY_HALLS' });
  const users = useUsers({ search, role: 'USER', size: 8 }, { enabled: kind === 'USERS' });
  const vendors = useVendors({ search, size: 8 }, { enabled: kind === 'VENDORS' });

  const options: Option[] =
    kind === 'STUDY_HALLS'
      ? (halls.data?.content ?? []).map((h) => ({ id: h.id, label: h.name, sub: [h.vendorBusinessName, h.city].filter(Boolean).join(' · ') }))
      : kind === 'USERS'
        ? (users.data?.content ?? []).map((u) => ({ id: u.id, label: u.email ?? u.phone ?? `Student #${u.id}`, sub: `ID ${u.id}` }))
        : (vendors.data?.content ?? []).map((v) => ({
            id: v.profile.vendorId,
            label: v.profile.businessName ?? v.profile.contactName ?? `Vendor #${v.profile.vendorId}`,
            sub: [v.profile.contactName, v.profile.city].filter(Boolean).join(' · '),
          }));
  const loading = kind === 'STUDY_HALLS' ? halls.isLoading : kind === 'USERS' ? users.isLoading : vendors.isLoading;

  function toggle(o: Option) {
    setLabels((l) => ({ ...l, [o.id]: o }));
    onChange(value.includes(o.id) ? value.filter((v) => v !== o.id) : [...value, o.id]);
  }

  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-full border bg-muted px-2.5 py-0.5 text-xs">
              {labels[v]?.label ?? knownLabels?.[v] ?? `#${v}`}
              <button type="button" disabled={disabled} aria-label={`Remove ${labels[v]?.label ?? knownLabels?.[v] ?? v}`} onClick={() => onChange(value.filter((x) => x !== v))}>
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input id={id} className="pl-8" placeholder={PLACEHOLDER[kind]} value={query} disabled={disabled} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border" role="listbox" aria-multiselectable>
        {loading ? (
          <li className="p-2">
            <Skeleton className="h-8 w-full" />
          </li>
        ) : options.length === 0 ? (
          <li className="p-3 text-xs text-muted-foreground">No matches</li>
        ) : (
          options.map((o) => {
            const selected = value.includes(o.id);
            return (
              <li key={o.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={disabled}
                  onClick={() => toggle(o)}
                  className={cn('flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted', selected && 'bg-primary-soft')}
                >
                  <span className={cn('size-4 shrink-0 rounded border', selected && 'border-primary bg-primary')} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.sub && <span className="block truncate text-xs text-muted-foreground">{o.sub}</span>}
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
