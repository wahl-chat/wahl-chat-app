import type { Locale } from '@/i18n/locales';
import type { AppEnv } from '@/lib/pwa/app-env';
import { BASE_URL, localizedPath } from '@/lib/seo';
import type { TokenMessage } from 'firebase-admin/messaging';
import type { PushMessage } from './messages';

/**
 * The site a push links to. Vercel Cron calls production by its vercel.app
 * address, and a link there would open in the browser instead of the
 * installed app, whose scope is the real domain. Dev has no cron: its sends
 * are started by hand or by the feed job, on the address the app runs at.
 */
export function pushOrigin(env: AppEnv, requestOrigin: string): string {
  return env === 'prod' ? BASE_URL : requestOrigin;
}

/** Where a tap leads: the message's path, in the subscriber's language, on
 * the deployment that sent it. */
export function messageUrl(
  message: PushMessage,
  locale: Locale,
  origin: string,
): string {
  const [pathname, search] = message.path.split('?');
  const localized = localizedPath(pathname, locale);
  return `${origin}${localized}${search ? `?${search}` : ''}`;
}

/**
 * The FCM message for one device. `webpush.notification` makes the push
 * visible as it arrives, which iOS demands of every push; `data.url` is what
 * our own click handler in public/service-worker.js opens.
 */
export function toFcmMessage({
  token,
  message,
  locale,
  origin,
  iconDir,
  ttlSeconds,
}: {
  token: string;
  message: PushMessage;
  locale: Locale;
  origin: string;
  iconDir: string;
  ttlSeconds: number;
}): TokenMessage {
  const url = messageUrl(message, locale, origin);
  return {
    token,
    data: { url, kind: message.kind },
    webpush: {
      headers: { TTL: String(ttlSeconds), Urgency: 'normal' },
      notification: {
        title: message.title,
        body: message.body,
        icon: `${origin}${iconDir}/icon-192.png`,
        // Android draws the status bar icon from the alpha channel only.
        badge: `${origin}/pwa/badge-96.png`,
        // One per kind: a newer push replaces one still unread.
        tag: message.kind,
        lang: locale,
        ...(message.image ? { image: message.image } : {}),
        actions: message.actions,
      },
      fcmOptions: { link: url },
    },
  };
}

// The token no longer reaches a device: the app was uninstalled, the
// permission revoked, or the browser rotated the token. Not
// `messaging/invalid-argument`: FCM also answers a bad message with it (an
// image it refuses, a payload too large), and one bad send would then delete
// every subscriber.
const GONE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export function isGoneToken(code: string | undefined): boolean {
  return code !== undefined && GONE_TOKEN_CODES.has(code);
}

/** The data-only message a new token is checked with, in a dry run. */
export function tokenCheckMessage(token: string): TokenMessage {
  return { token, data: { kind: 'check' } };
}

/**
 * Whether a dry run of `tokenCheckMessage` failed for its token. Unlike a
 * real send, `messaging/invalid-argument` counts here: the check message is
 * fixed and valid, so only a malformed token can draw it.
 */
export function isRejectedToken(code: string | undefined): boolean {
  return isGoneToken(code) || code === 'messaging/invalid-argument';
}
