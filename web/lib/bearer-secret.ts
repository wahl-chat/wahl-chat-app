import 'server-only';

import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

/** The secrets our schedulers and jobs call the web with. */
type SecretName = 'CRON_SECRET' | 'REVALIDATE_SECRET' | 'PUSH_SECRET';

/** Whether an Authorization header carries `secret`, compared in constant
 * time. */
function bearerMatches(header: string | null, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header ?? '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The response for a request that does not carry the secret `name` as its
 * bearer, or null when it does. A deployment without the secret answers 500
 * and logs it, so a missing variable is not mistaken for a wrong caller.
 */
export function rejectUnlessBearer(
  request: Pick<Request, 'headers'>,
  name: SecretName,
): NextResponse | null {
  const secret = process.env[name];
  if (!secret) {
    console.error(`${name} is not configured`);
    return NextResponse.json({ error: 'Not configured' }, { status: 500 });
  }
  if (!bearerMatches(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}
