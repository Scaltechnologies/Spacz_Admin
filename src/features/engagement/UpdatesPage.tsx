import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Archive, Eye, EyeOff, Megaphone, Pencil, Plus } from 'lucide-react';
import { useArchiveUpdate, useSaveUpdate, useSetUpdatePublished, useUpdates } from './api';
import { PageHeader, RelativeTime } from '@/components/shared/layout-bits';
import { ConfirmDialog } from '@/components/shared/ModerationDialog';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label, Skeleton, Switch } from '@/components/ui/primitives';
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/dialog';
import { isApiError } from '@/lib/api/errors';
import { toastError } from '@/lib/api/mutations';
import { cn } from '@/lib/utils';
import type { PlatformUpdate } from '@/lib/api/types';

/** Mirrors PlatformUpdateRequest. */
const updateSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120, 'At most 120 characters'),
  description: z.string().trim().min(1, 'Write the update').max(2000, 'At most 2000 characters'),
  published: z.boolean(),
});
type UpdateValues = z.infer<typeof updateSchema>;

function UpdateForm({ update, open, onOpenChange }: { update: PlatformUpdate | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveUpdate();
  const form = useForm<UpdateValues>({ resolver: zodResolver(updateSchema), defaultValues: { title: '', description: '', published: false } });
  useEffect(() => {
    if (open) form.reset(update ? { title: update.title, description: update.description, published: update.published } : { title: '', description: '', published: false });
  }, [open, update, form]);
  const { errors } = form.formState;
  const desc = form.watch('description');
  const submit = form.handleSubmit((v) =>
    save.mutate(
      { id: update?.id, body: { title: v.title.trim(), description: v.description.trim(), published: v.published } },
      {
        onSuccess: () => onOpenChange(false),
        onError: (e) => {
          if (isApiError(e) && e.fieldErrors.length) {
            for (const fe of e.fieldErrors) form.setError(fe.field as keyof UpdateValues, { message: fe.message });
            return;
          }
          toastError(e, 'Could not save the update');
        },
      },
    ),
  );
  return (
    <Sheet open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <SheetContent>
        <form onSubmit={submit} noValidate className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>{update ? 'Edit update' : 'New platform update'}</SheetTitle>
            <SheetDescription>Shown in the student app under Notifications → Updates.</SheetDescription>
          </SheetHeader>
          <SheetBody className="space-y-5">
            <div className="grid gap-2">
              <Label htmlFor="u-title">
                Title <span className="text-destructive">*</span>
              </Label>
              <Input id="u-title" placeholder="New study halls in Kukatpally" aria-invalid={!!errors.title} {...form.register('title')} />
              {errors.title && <p className="text-xs text-destructive">{errors.title.message}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="u-desc">
                Message <span className="text-destructive">*</span>
              </Label>
              <Textarea id="u-desc" rows={8} maxLength={2000} aria-invalid={!!errors.description} {...form.register('description')} />
              <p className={cn('text-xs', errors.description ? 'text-destructive' : 'text-muted-foreground')}>{errors.description?.message ?? `${desc.length} / 2000`}</p>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <span>
                <span className="block text-sm font-medium">Published</span>
                <span className="block text-xs text-muted-foreground">Off saves a draft that students don’t see.</span>
              </span>
              <Switch checked={form.watch('published')} onCheckedChange={(v) => form.setValue('published', v, { shouldDirty: true })} />
            </label>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {update ? 'Save changes' : form.watch('published') ? 'Publish' : 'Save draft'}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

export default function UpdatesPage() {
  const [page, setPage] = useState(0);
  const { data, isLoading, error, refetch, isFetching } = useUpdates({ page, size: 20 });
  const [editing, setEditing] = useState<PlatformUpdate | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [archiving, setArchiving] = useState<PlatformUpdate | null>(null);
  const publish = useSetUpdatePublished();
  const archive = useArchiveUpdate();
  const openForm = (u: PlatformUpdate | null) => {
    setEditing(u);
    setFormOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform updates"
        description="News for students: new halls, features and changes. For a push notification to a group, use Announcements."
        actions={
          <Button onClick={() => openForm(null)}>
            <Plus /> New update
          </Button>
        }
      />
      {isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Card>
      ) : !data?.content.length ? (
        <Card>
          <EmptyState
            icon={<Megaphone className="size-6" />}
            title="No updates yet"
            action={
              <Button size="sm" onClick={() => openForm(null)}>
                <Plus /> New update
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className={cn('divide-y', isFetching && 'opacity-70')}>
          {data.content.map((u) => (
            <article key={u.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{u.title}</h3>
                  <StatusBadge status={u.published ? 'PUBLISHED' : 'DRAFT'} />
                </div>
                <p className="line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">{u.description}</p>
                <p className="text-xs text-muted-foreground">
                  {u.published && u.publishedAt ? (
                    <>
                      Published <RelativeTime value={u.publishedAt} />
                    </>
                  ) : (
                    <>
                      Edited <RelativeTime value={u.updatedAt} />
                    </>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => openForm(u)}>
                  <Pencil /> Edit
                </Button>
                <Button size="sm" variant={u.published ? 'outline' : 'default'} loading={publish.isPending && publish.variables?.id === u.id} onClick={() => publish.mutate(u)}>
                  {u.published ? <EyeOff /> : <Eye />} {u.published ? 'Unpublish' : 'Publish'}
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setArchiving(u)}>
                  <Archive /> Archive
                </Button>
              </div>
            </article>
          ))}
        </Card>
      )}
      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          Page {page + 1} of {data.totalPages}
          <Button size="sm" variant="outline" disabled={data.first} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={data.last} onClick={() => setPage((p) => p + 1)}>
            Next
          </Button>
        </div>
      )}
      <UpdateForm update={editing} open={formOpen} onOpenChange={setFormOpen} />
      <ConfirmDialog
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Archive “${archiving?.title}”?`}
        description="It disappears from the student app and this list."
        confirmLabel="Archive"
        destructive
        pending={archive.isPending}
        onConfirm={() => archiving && archive.mutate(archiving, { onSettled: () => setArchiving(null) })}
      />
    </div>
  );
}
