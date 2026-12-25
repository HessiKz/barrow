import { mediaTypeFromName } from '@/lib/courier/kyc-playback';

const PASS = [
  'Content-Type',
  'Content-Length',
  'Content-Range',
  'Accept-Ranges',
  'ETag',
  'Last-Modified',
] as const;

export function playbackResponseHeaders(upstream: Headers, filename: string): Headers {
  const headers = new Headers();
  for (const key of PASS) {
    const value = upstream.get(key);
    if (value) headers.set(key, value);
  }
  if (!headers.has('Content-Type')) {
    const inferred = mediaTypeFromName(filename);
    headers.set('Content-Type', inferred || 'application/octet-stream');
  }
  if (!headers.has('Accept-Ranges')) headers.set('Accept-Ranges', 'bytes');
  // ID documents, faces and parcel photos: never kept by a browser or proxy.
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return headers;
}
