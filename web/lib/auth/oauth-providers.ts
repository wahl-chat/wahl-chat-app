import type { FirebaseError } from 'firebase/app';
import {
  type AuthProvider,
  GithubAuthProvider,
  GoogleAuthProvider,
  type OAuthCredential,
  OAuthProvider,
} from 'firebase/auth';

export type OAuthProviderId = 'google' | 'github' | 'apple';

// Sign in with Apple needs a Services ID and key in Apple's developer
// account and the provider switched on in each Firebase project. Until both
// are done for a deployment, the button stays hidden there, so nobody meets
// a sign-in that fails.
export const APPLE_SIGN_IN_ENABLED =
  process.env.NEXT_PUBLIC_APPLE_SIGN_IN === 'true';

/** As the provider writes its own name. */
export const PROVIDER_NAMES: Record<OAuthProviderId, string> = {
  google: 'Google',
  github: 'GitHub',
  apple: 'Apple',
};

const FIREBASE_PROVIDER_IDS: Record<string, OAuthProviderId> = {
  'google.com': 'google',
  'github.com': 'github',
  'apple.com': 'apple',
};

export function createProvider(id: OAuthProviderId): AuthProvider {
  switch (id) {
    case 'google':
      return new GoogleAuthProvider();
    case 'github':
      return new GithubAuthProvider();
    case 'apple': {
      const apple = new OAuthProvider('apple.com');
      // Apple shares these on the first sign-in only, and the email may be
      // a private relay address.
      apple.addScope('email');
      apple.addScope('name');
      return apple;
    }
  }
}

/** The provider credential a failed link carries, to sign in with instead. */
export function credentialFromError(
  id: OAuthProviderId,
  error: FirebaseError,
): OAuthCredential | null {
  switch (id) {
    case 'google':
      return GoogleAuthProvider.credentialFromError(error);
    case 'github':
      return GithubAuthProvider.credentialFromError(error);
    case 'apple':
      return OAuthProvider.credentialFromError(error);
  }
}

/** `apple.com` → `Apple`; an id we do not offer is shown as it is. */
export function providerName(firebaseProviderId: string): string {
  const id = FIREBASE_PROVIDER_IDS[firebaseProviderId];
  return id ? PROVIDER_NAMES[id] : firebaseProviderId;
}
