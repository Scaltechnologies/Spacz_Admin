import { useId, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { api, API_BASE_URL } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';

/** Same limits as admin-service (spacz.storage.max-image-bytes, JPEG/PNG checked by content on the server). */
export const MAX_IMAGE_BYTES = 1_887_436;
const ACCEPTED = ['image/jpeg', 'image/png'];

interface MediaUploadResponse {
  path: string;
  contentType: string;
  sizeBytes: number;
}

interface ImageUploadFieldProps {
  /** The saved image URL ('' when none). */
  value: string;
  onChange: (url: string) => void;
  /** Lets a form block submission while an upload is in flight. */
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
  id?: string;
}

/**
 * "Upload Photo": picks a JPEG/PNG from the device, uploads it (multipart) to POST /api/admin/media/images and
 * stores the public URL it is served at. Shows a preview, a loading state and upload errors.
 */
export function ImageUploadField({ value, onChange, onUploadingChange, disabled, id }: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!ACCEPTED.includes(file.type)) {
      setError('Choose a JPEG or PNG image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError(`The image is ${(file.size / 1024 / 1024).toFixed(1)} MB. Choose one up to 1.8 MB.`);
      return;
    }
    const form = new FormData();
    form.append('file', file);
    setUploading(true);
    onUploadingChange?.(true);
    try {
      const saved = await api.upload<MediaUploadResponse>('/api/admin/media/images', form);
      onChange(`${API_BASE_URL}${saved.path}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
    }
  }

  return (
    <div className="grid gap-2">
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPTED.join(',')}
        className="sr-only"
        disabled={disabled || uploading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ''; // allow choosing the same file again after an error
          if (file) void upload(file);
        }}
      />
      {value ? (
        <div className="overflow-hidden rounded-xl border">
          <img src={value} alt="Uploaded image preview" className="h-36 w-full bg-muted object-cover" />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={uploading}
          disabled={disabled || uploading}
          onClick={() => inputRef.current?.click()}>
          {!uploading && <ImageUp aria-hidden />}
          {uploading ? 'Uploading…' : value ? 'Replace photo' : 'Upload Photo'}
        </Button>
        {value && !uploading ? (
          <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange('')}>
            <Trash2 aria-hidden />
            Remove
          </Button>
        ) : null}
        <span className="text-xs text-muted-foreground">JPEG or PNG, up to 1.8 MB</span>
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
