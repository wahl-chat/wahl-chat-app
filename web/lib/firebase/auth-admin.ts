import 'server-only';

import { getAuth } from 'firebase-admin/auth';
import { getAdminApp } from './firebase-admin-app';

export async function verifyFirebaseIdToken(idToken: string) {
  return getAuth(getAdminApp()).verifyIdToken(idToken);
}

/** The caller's uid from their Firebase ID token, or null when the token is
 * missing or does not verify. Anonymous users have a uid too. */
export async function callerUid(
  request: Pick<Request, 'headers'>,
): Promise<string | null> {
  const token = request.headers
    .get('authorization')
    ?.match(/^Bearer (.+)$/)?.[1];
  if (!token) {
    return null;
  }
  try {
    return (await verifyFirebaseIdToken(token)).uid;
  } catch {
    return null;
  }
}
