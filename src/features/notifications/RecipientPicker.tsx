import { useState } from 'react';
import { Check, Info, Loader2, Search, UserPlus, X } from 'lucide-react';
import { usePeopleSearch, type Person } from './people';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/primitives';
import { Badge } from '@/components/ui/badge';
import { useDebounce } from '@/hooks';
import { ROLE_META } from '@/lib/status';
import { cn } from '@/lib/utils';

const KINDS = [
  { value: 'USER', label: 'Students', placeholder: 'Search students by phone or email…' },
  { value: 'VENDOR', label: 'Partners', placeholder: 'Search partners by name, phone or email…' },
  { value: 'ADMIN', label: 'Admins', placeholder: 'Search admins by email or phone…' },
] as const;

export const MAX_RECIPIENTS = 500;

/** Search people by name and pick them; the chosen ones show as removable chips. */
export function RecipientPicker({
  selected,
  onToggle,
  onClear,
}: {
  selected: Map<number, Person>;
  onToggle: (p: Person) => void;
  onClear: () => void;
}) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['value']>('USER');
  const [term, setTerm] = useState('');
  const debounced = useDebounce(term, 300);
  const { people, isLoading, isFetching, total } = usePeopleSearch(debounced, kind);
  const current = KINDS.find((k) => k.value === kind)!;
  const full = selected.size >= MAX_RECIPIENTS;

  return (
    <div className="space-y-3">
      {/* Chosen people */}
      <div className="min-h-12 rounded-xl border bg-muted/30 p-2">
        {selected.size === 0 ? (
          <p className="flex h-8 items-center gap-2 px-1 text-sm text-muted-foreground">
            <UserPlus className="size-4" /> Nobody selected yet. Search below and click a name to add them.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {[...selected.values()].map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pr-1 pl-0.5 text-[13px] shadow-xs">
                <Avatar name={p.name} src={p.avatarUrl} className="size-6 text-[10px]" />
                <span className="max-w-40 truncate font-medium">{p.name}</span>
                <span className={cn('size-1.5 rounded-full', p.role === 'VENDOR' ? 'bg-amber-500' : p.role === 'ADMIN' ? 'bg-violet-500' : 'bg-primary')} aria-hidden />
                <button
                  type="button"
                  onClick={() => onToggle(p)}
                  className="flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={`Remove ${p.name}`}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            <button type="button" onClick={onClear} className="ml-1 cursor-pointer text-xs font-medium text-muted-foreground hover:text-destructive">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Directory */}
      <div className="overflow-hidden rounded-xl border">
        <div className="flex items-center gap-1 border-b bg-muted/30 p-1">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setKind(k.value)}
              className={cn(
                'h-8 flex-1 cursor-pointer rounded-lg text-[13px] font-medium transition-colors',
                kind === k.value ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {k.label}
            </button>
          ))}
        </div>
        <div className="relative border-b">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={current.placeholder}
            className="h-11 rounded-none border-0 pl-9 shadow-none focus-visible:ring-0"
            aria-label={current.placeholder}
          />
          {isFetching && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>
        <ul className="scrollbar-thin max-h-72 overflow-y-auto" role="listbox" aria-multiselectable aria-label={`${current.label} results`}>
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <li key={i} className="flex items-center gap-3 px-3 py-2.5">
                <span className="size-9 animate-pulse rounded-full bg-muted" />
                <span className="h-4 w-40 animate-pulse rounded bg-muted" />
              </li>
            ))
          ) : people.length === 0 ? (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">
              No {current.label.toLowerCase()} match “{debounced}”.
            </li>
          ) : (
            people.map((p) => {
              const isSelected = selected.has(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={!isSelected && full}
                    onClick={() => onToggle(p)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50',
                      isSelected && 'bg-primary-soft/50',
                    )}
                  >
                    <Avatar name={p.name} src={p.avatarUrl} className="size-9" />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm font-medium', p.pending && 'text-muted-foreground')}>{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {p.contact ?? '—'} · #{p.id}
                      </span>
                    </span>
                    <Badge tone={ROLE_META[p.role]?.tone ?? 'neutral'}>{ROLE_META[p.role]?.label ?? p.role}</Badge>
                    <span
                      className={cn(
                        'flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                        isSelected ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
                      )}
                      aria-hidden
                    >
                      {isSelected && <Check className="size-3.5" strokeWidth={3} />}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
        <div className="flex items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          <span>
            {debounced ? `${total} match${total === 1 ? '' : 'es'}` : `Newest ${current.label.toLowerCase()}`}
            {total > people.length ? ` · showing ${people.length}` : ''}
          </span>
          {kind !== 'VENDOR' && (
            <span className="inline-flex items-center gap-1">
              <Info className="size-3" /> Names come from profiles; search by phone or email
            </span>
          )}
        </div>
      </div>
      {full && <p className="text-xs text-amber-700 dark:text-amber-300">You can send to at most {MAX_RECIPIENTS} people at once. Use an audience for more.</p>}
    </div>
  );
}
