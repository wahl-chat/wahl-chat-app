import { BASE_URL } from '@/lib/seo';
import { headers } from 'next/headers';

/**
 * The address a request reached, from its headers. A link previewed from a
 * preview or dev deployment must name that deployment's own images: the
 * production site may not have them yet. Behind Vercel's proxy the
 * forwarded headers carry the public host; `host` is the fallback.
 */
export function originFromHeaders(headersList: Pick<Headers, 'get'>): string {
  const host = headersList.get('x-forwarded-host') ?? headersList.get('host');
  if (!host) {
    return BASE_URL;
  }
  const proto =
    headersList.get('x-forwarded-proto') ??
    (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** The address this request reached. Server-side only. */
export async function requestOrigin(): Promise<string> {
  return originFromHeaders(await headers());
}
