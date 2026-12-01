import { API_BASE_URL } from '@/lib/api/client';

const MEDIA_PATH = '/api/studyhalls/media/';

/**
 * Vendor-uploaded photos are stored as `/api/studyhalls/media/...` and the studyhall-service turns them
 * into absolute URLs on the host it was called on. Admin requests reach it through admin-service, so
 * that host is the internal service address (e.g. `http://studyhall-service:8083`), which a browser
 * cannot load. Re-root any media path onto the public gateway; external URLs (CDN) pass through.
 */
export function mediaUrl(src: string | null | undefined): string | undefined {
  if (!src) return undefined;
  const at = src.indexOf(MEDIA_PATH);
  if (at < 0) return src;
  return `${API_BASE_URL}${src.slice(at)}`;
}
