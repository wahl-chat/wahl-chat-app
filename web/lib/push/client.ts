import type { Locale } from '@/i18n/locales';
import { browserStorage } from '@/lib/browser-storage';
import { app, auth } from '@/lib/firebase/firebase';
import { detectPlatform } from '@/lib/pwa/detect';
import { displayMode } from '@/lib/pwa/display-mode';
import { type ForegroundPush, parseForegroundPush } from './foreground';
import { type PushTopic, isPushTopic, normalizeTopics } from './topics';

// The browser half of push: permission, the FCM token, and this device's
// choice, kept in localStorage so the sheet and the menu know it without a
// server round-trip. The server holds the same choice with the token.

const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

/** Without the project's Web Push key no token can be issued, so nothing
 * about push is shown. */
export function pushConfigured(): boolean {
  return Boolean(VAPID_KEY);
}

/**
 * - `supported`: this browser can receive pushes.
 * - `needs-install`: an iPhone or iPad outside the installed app; Safari
 *   offers push only to home-screen apps.
 * - `unsupported`: no push here at all.
 */
export type PushSupport = 'supported' | 'needs-install' | 'unsupported';

export function pushSupport(): PushSupport {
  if (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  ) {
    return 'supported';
  }
  const { device } = detectPlatform({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
  });
  return device === 'apple' && displayMode() === 'browser'
    ? 'needs-install'
    : 'unsupported';
}

/** Browser only; a browser without notifications reads as blocked. */
export function notificationPermission(): NotificationPermission {
  return typeof window !== 'undefined' && 'Notification' in window
    ? Notification.permission
    : 'denied';
}

// --- This device's choice -------------------------------------------------

type DeviceState = {
  token: string;
  topics: PushTopic[];
  /** The device's own date of the last refresh, YYYY-MM-DD. */
  refreshedOn: string;
};

const STATE_KEY = 'push:device';
const listeners = new Set<() => void>();
let cached: DeviceState | null | undefined;

function readState(): DeviceState | null {
  try {
    const raw = browserStorage()?.getItem(STATE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<DeviceState>) : null;
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      Array.isArray(parsed.topics) &&
      typeof parsed.refreshedOn === 'string'
    ) {
      return {
        token: parsed.token,
        topics: normalizeTopics(parsed.topics.filter(isPushTopic)),
        refreshedOn: parsed.refreshedOn,
      };
    }
  } catch {
    // Unreadable: as if nothing was chosen.
  }
  return null;
}

function writeState(next: DeviceState | null) {
  cached = next;
  try {
    if (next) {
      browserStorage()?.setItem(STATE_KEY, JSON.stringify(next));
    } else {
      browserStorage()?.removeItem(STATE_KEY);
    }
  } catch {
    // Without storage the choice lives for this page only; the server has it.
  }
  for (const listener of listeners) listener();
}

function deviceState(): DeviceState | null {
  if (cached === undefined) {
    cached = readState();
  }
  return cached;
}

const NO_TOPICS: PushTopic[] = [];

/** The topics this device gets, for `useSyncExternalStore`. */
export function subscribedTopics(): PushTopic[] {
  return deviceState()?.topics ?? NO_TOPICS;
}

export function serverSubscribedTopics(): PushTopic[] {
  return NO_TOPICS;
}

export function subscribeToTopics(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function localDate(now = new Date()): string {
  return now.toLocaleDateString('en-CA');
}

// --- Token and server ------------------------------------------------------

async function messagingToken(): Promise<string> {
  const { getMessaging, getToken, isSupported } = await import(
    'firebase/messaging'
  );
  if (!(await isSupported())) {
    throw new Error('Push is not supported here');
  }
  // The worker registered by AuthServiceWorkerProvider receives the pushes;
  // without this FCM would register a second one of its own.
  const registration = await navigator.serviceWorker.ready;
  return getToken(getMessaging(app), {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration: registration,
  });
}

/**
 * Pushes that arrive while a window of the site is visible: the service
 * worker hands them to the page instead of showing them. Resolves to the
 * function that stops listening.
 */
export async function listenForForegroundPush(
  onPush: (push: ForegroundPush) => void,
): Promise<() => void> {
  const { getMessaging, isSupported, onMessage } = await import(
    'firebase/messaging'
  );
  if (!(await isSupported())) {
    return () => {};
  }
  return onMessage(getMessaging(app), (payload) => {
    const push = parseForegroundPush(payload, window.location.origin);
    if (push) onPush(push);
  });
}

async function callServer(
  method: 'PUT' | 'DELETE',
  body: Record<string, unknown>,
): Promise<void> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Not signed in');
  }
  const response = await fetch('/api/push/subscription', {
    method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Push subscription ${method} failed: ${response.status}`);
  }
}

async function register(topics: PushTopic[], locale: Locale): Promise<void> {
  const token = await messagingToken();
  const previous = deviceState();
  await callServer('PUT', {
    token,
    topics,
    locale,
    display_mode: displayMode(),
  });
  // A rotated token leaves the old one on the server; FCM would report it
  // gone on the next send, but removing it now keeps the list exact.
  if (previous && previous.token !== token) {
    await callServer('DELETE', { token: previous.token }).catch(() => {});
  }
  writeState({
    token,
    topics: normalizeTopics(topics),
    refreshedOn: localDate(),
  });
}

export type EnableOutcome = 'subscribed' | 'denied' | 'dismissed' | 'failed';

/**
 * Asks for permission and subscribes. Call it straight from the tap: iOS
 * shows the system dialog only within a user gesture, which an await before
 * `requestPermission` would end.
 */
export async function enablePush(
  topics: PushTopic[],
  locale: Locale,
): Promise<EnableOutcome> {
  let permission: NotificationPermission;
  try {
    permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
  } catch {
    return 'failed';
  }
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'dismissed';
  try {
    await register(topics, locale);
    return 'subscribed';
  } catch (error) {
    console.error('Failed to subscribe to push', error);
    return 'failed';
  }
}

/** Saves a new choice for a device that has permission; no topics turns
 * push off and removes the token from the server. */
export async function savePushTopics(
  topics: PushTopic[],
  locale: Locale,
): Promise<boolean> {
  try {
    if (topics.length === 0) {
      const state = deviceState();
      if (state) {
        await callServer('DELETE', { token: state.token });
      }
      writeState(null);
    } else {
      await register(topics, locale);
    }
    return true;
  } catch (error) {
    console.error('Failed to save push topics', error);
    return false;
  }
}

/**
 * Once a day per device: refreshes the token (browsers rotate it) and so the
 * server's `last_seen_at`. A revoked permission takes the device off the
 * server's list; without that it would be pushed to until FCM objects.
 */
export async function refreshPush(locale: Locale): Promise<void> {
  const state = deviceState();
  if (!state || state.refreshedOn === localDate()) {
    return;
  }
  try {
    if (notificationPermission() === 'granted') {
      await register(state.topics, locale);
    } else {
      await callServer('DELETE', { token: state.token });
      writeState(null);
    }
  } catch (error) {
    // Tomorrow's refresh tries again.
    console.error('Failed to refresh push subscription', error);
  }
}
