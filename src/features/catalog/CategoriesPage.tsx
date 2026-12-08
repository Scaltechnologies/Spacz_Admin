import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, LayoutGrid, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  useCategories,
  useCategoryHalls,
  useDeleteCategory,
  useSaveCategory,
  useSetCategoryActive,
  useSetCategoryHalls,
  type Category,
} from './categories-api';
import { ImageUploadField } from '@/components/shared/ImageUploadField';
import { PageHeader } from '@/components/shared/layout-bits';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { TargetPicker } from '@/components/shared/TargetPicker';
import { Callout, EmptyState, ErrorState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, Skeleton, Switch, Tooltip } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { useUrlState } from '@/hooks';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { cn } from '@/lib/utils';

/** Mirrors CategoryRequest bean validation in studyhall-service. */
const schema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60, 'At most 60 characters'),
  description: z.string().trim().max(300, 'At most 300 characters').optional(),
  iconUrl: z.string().trim().max(500).optional(),
  displayOrder: z.coerce.number().int('Whole numbers only').min(0, '0 or more').max(9999, 'At most 9999'),
  active: z.boolean(),
});
type Values = z.infer<typeof schema>;

function monogram(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase();
}

/** The tile the student app shows: the uploaded icon, or a two-letter monogram when there is none. */
function CategoryTile({ category, className }: { category: Pick<Category, 'name' | 'iconUrl'>; className?: string }) {
  return (
    <span className={cn('flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F0F4FA] text-[#123B6D]', className)}>
      {category.iconUrl ? (
        <img src={category.iconUrl} alt="" className="size-9 object-contain" />
      ) : (
        <span className="text-base font-bold tracking-wide">{monogram(category.name) || '?'}</span>
      )}
    </span>
  );
}

function Field({ id, label, required, error, hint, children }: { id: string; label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {(error || hint) && <p className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}>{error ?? hint}</p>}
    </div>
  );
}

function CategoryForm({ category, nextOrder, open, onOpenChange }: { category: Category | null; nextOrder: number; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveCategory();
  const [uploading, setUploading] = useState(false);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', description: '', iconUrl: '', displayOrder: nextOrder, active: true },
  });
  useEffect(() => {
    if (open) {
      form.reset(
        category
          ? { name: category.name, description: category.description ?? '', iconUrl: category.iconUrl ?? '', displayOrder: category.displayOrder, active: category.active }
          : { name: '', description: '', iconUrl: '', displayOrder: nextOrder, active: true },
      );
    }
  }, [open, category, nextOrder, form]);
  const { errors } = form.formState;
  const name = form.watch('name');
  const iconUrl = form.watch('iconUrl');

  const submit = form.handleSubmit((v) => {
    save.mutate(
      {
        id: category?.id,
        body: {
          name: v.name.trim(),
          description: v.description?.trim() || null,
          iconUrl: v.iconUrl?.trim() || null,
          displayOrder: v.displayOrder,
          active: v.active,
        },
      },
      {
        onSuccess: () => onOpenChange(false),
        onError: (e) => {
          if (isApiError(e) && e.code === 'DUPLICATE_RESOURCE') {
            form.setError('name', { message: e.message || 'Another category already has this name.' });
            return;
          }
          if (isApiError(e) && e.fieldErrors.length) {
            for (const fe of e.fieldErrors) form.setError(fe.field as keyof Values, { message: fe.message });
            return;
          }
          toastError(e, 'Could not save the category');
        },
      },
    );
  });

  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <form onSubmit={submit} noValidate className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{category ? `Edit ${category.name}` : 'New space category'}</SheetTitle>
            <SheetDescription>Active categories appear in the student app’s “Explore by space” row, in display order.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            <div className="flex items-center gap-3 rounded-xl border p-3">
              <CategoryTile category={{ name: name || 'New', iconUrl: iconUrl || null }} />
              <div className="text-xs text-muted-foreground">
                Preview of the tile in the app. Without an icon, the first two letters are shown.
              </div>
            </div>
            <Field id="c-name" label="Name" required error={errors.name?.message} hint="Short: it shows under a 64 px tile, two lines at most.">
              <Input id="c-name" placeholder="Libraries" maxLength={60} aria-invalid={!!errors.name} {...form.register('name')} />
            </Field>
            <Field id="c-icon" label="Icon" error={errors.iconUrl?.message} hint="Square PNG with a transparent background works best (about 96 × 96).">
              <ImageUploadField
                id="c-icon"
                value={iconUrl ?? ''}
                onChange={(url) => form.setValue('iconUrl', url, { shouldDirty: true, shouldValidate: true })}
                onUploadingChange={setUploading}
                disabled={save.isPending}
              />
            </Field>
            <Field id="c-desc" label="Description" error={errors.description?.message} hint="For admins; not shown in the app.">
              <Textarea id="c-desc" rows={3} maxLength={300} {...form.register('description')} />
            </Field>
            <Field id="c-order" label="Display order" error={errors.displayOrder?.message} hint="Lower numbers show first.">
              <Input id="c-order" type="number" min={0} max={9999} className="w-32" {...form.register('displayOrder')} />
            </Field>
            <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <span>
                <span className="block text-sm font-medium">Show in the app</span>
                <span className="block text-xs text-muted-foreground">Hidden categories keep their halls but don’t appear to students.</span>
              </span>
              <Switch checked={form.watch('active')} onCheckedChange={(v) => form.setValue('active', v, { shouldDirty: true })} />
            </label>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending} disabled={uploading}>
              {category ? 'Save changes' : 'Create category'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function HallsSheet({ category, onOpenChange }: { category: Category | null; onOpenChange: (o: boolean) => void }) {
  const halls = useCategoryHalls(category?.id ?? null);
  const save = useSetCategoryHalls();
  const [picked, setPicked] = useState<number[] | null>(null);
  const open = !!category;

  useEffect(() => {
    if (!open) setPicked(null);
  }, [open]);
  useEffect(() => {
    if (open && halls.data && picked === null) setPicked(halls.data.map((h) => h.id));
  }, [open, halls.data, picked]);

  const knownLabels = useMemo(() => Object.fromEntries((halls.data ?? []).map((h) => [h.id, h.name])), [halls.data]);
  const notLive = (halls.data ?? []).filter((h) => h.status !== 'ACTIVE');

  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <div className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>Halls in {category?.name}</SheetTitle>
            <SheetDescription>Students who tap this category see these halls (live ones only). A hall can be in several categories.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-4">
            {halls.isLoading || picked === null ? (
              halls.error ? (
                <ErrorState error={halls.error} onRetry={() => void halls.refetch()} />
              ) : (
                <Skeleton className="h-40 rounded-xl" />
              )
            ) : (
              <>
                <TargetPicker kind="STUDY_HALLS" value={picked} onChange={setPicked} knownLabels={knownLabels} disabled={save.isPending} />
                {notLive.length > 0 && (
                  <Callout tone="info" title={`${notLive.length} not live`}>
                    <ul className="mt-1 space-y-1">
                      {notLive.map((h) => (
                        <li key={h.id} className="flex items-center gap-2">
                          {h.name} <StatusBadge status={h.status} />
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1">They stay tagged and appear once they are live.</p>
                  </Callout>
                )}
              </>
            )}
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button
              type="button"
              loading={save.isPending}
              disabled={picked === null}
              onClick={() => category && picked && save.mutate({ category, hallIds: picked }, { onSuccess: () => onOpenChange(false) })}
            >
              Save halls{picked ? ` (${picked.length})` : ''}
            </Button>
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function CategoriesPage() {
  const url = useUrlState();
  const { data, isLoading, error, refetch, isFetching } = useCategories();
  const setActive = useSetCategoryActive();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState<Category | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [hallsFor, setHallsFor] = useState<Category | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Category | null>(null);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  useEffect(() => {
    if (url.get('new') === '1') {
      openNew();
      url.set({ new: undefined }, { replace: true });
    }
  }, [url]);

  const items = data ?? [];
  const nextOrder = items.length ? Math.max(...items.map((c) => c.displayOrder)) + 1 : 1;

  return (
    <div>
      <PageHeader
        title="Space categories"
        description="The “Explore by space” row on the student app’s home screen: Study Halls, Libraries, Reading Rooms…"
        actions={
          <Button onClick={openNew}>
            <Plus /> New category
          </Button>
        }
      />

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : !items.length ? (
        <Card>
          <EmptyState
            icon={<LayoutGrid className="size-6" />}
            title="No categories yet"
            description="Until you add one, the student app hides the row."
            action={
              <Button size="sm" onClick={openNew}>
                <Plus /> Add the first category
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className={cn('overflow-hidden', isFetching && 'opacity-80')}>
          <ul className="divide-y">
            {items.map((c) => (
              <li key={c.id} className={cn('flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center', !c.active && 'bg-muted/20')}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <CategoryTile category={c} className={cn(!c.active && 'opacity-60')} />
                  <div className="min-w-0">
                    <div className={cn('font-medium', !c.active && 'text-muted-foreground')}>{c.name}</div>
                    <div className="text-[13px] text-muted-foreground">
                      Order {c.displayOrder} · {c.hallCount} {c.hallCount === 1 ? 'hall' : 'halls'}
                      {c.description ? ` · ${c.description}` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={c.active ? 'success' : 'neutral'}>{c.active ? 'Showing' : 'Hidden'}</Badge>
                  <Tooltip content={c.active ? 'Hide from the app' : 'Show in the app'}>
                    <span>
                      <Switch
                        checked={c.active}
                        disabled={setActive.isPending && setActive.variables?.id === c.id}
                        onCheckedChange={() => setActive.mutate(c)}
                        aria-label={`${c.active ? 'Hide' : 'Show'} ${c.name}`}
                      />
                    </span>
                  </Tooltip>
                  <Button variant="outline" size="sm" onClick={() => setHallsFor(c)}>
                    <Building2 /> Halls
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Edit ${c.name}`}
                    onClick={() => {
                      setEditing(c);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`} onClick={() => setConfirmDelete(c)}>
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <CategoryForm category={editing} nextOrder={nextOrder} open={formOpen} onOpenChange={setFormOpen} />
      <HallsSheet category={hallsFor} onOpenChange={(o) => !o && setHallsFor(null)} />
      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title={`Delete ${confirmDelete?.name}?`}
        description={`It disappears from the app and its ${confirmDelete?.hallCount ?? 0} hall tags are removed. The halls themselves are not changed. This can’t be undone; to hide it for now, switch it off instead.`}
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => confirmDelete && remove.mutate(confirmDelete, { onSettled: () => setConfirmDelete(null) })}
      />
    </div>
  );
}
