/** The part of localStorage most callers need; tests pass a fake. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/** The browser's localStorage, or null where it is missing or blocked. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** sessionStorage, or null where it is missing or blocked. */
export function browserSession(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Whether `key` was claimed in this browser, or null where storage is
 * missing or blocked and nobody can tell: each caller decides what that
 * means for it. */
export function isClaimed(
  storage: StorageLike | null,
  key: string,
): boolean | null {
  if (!storage) {
    return null;
  }
  try {
    return storage.getItem(key) !== null;
  } catch {
    return null;
  }
}

/**
 * True the first time a key is claimed in this browser and false ever after,
 * across reloads and tabs. Without storage it is always true: an event may
 * then be counted twice, but it is never lost.
 */
export function claimOnce(storage: StorageLike | null, key: string): boolean {
  if (!storage) {
    return true;
  }
  try {
    if (storage.getItem(key) !== null) {
      return false;
    }
    storage.setItem(key, '1');
  } catch {
    // Storage blocked: count it, as without storage.
  }
  return true;
}
