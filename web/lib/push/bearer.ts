import 'server-only';

import { timingSafeEqual } from 'node:crypto';

/** Whether an Authorization header carries `secret`, compared in constant
 * time. A missing secret matches nothing. */
export function bearerMatches(
  header: string | null,
  secret: string | undefined,
): boolean {
  if (!secret) {
    return false;
  }
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}
