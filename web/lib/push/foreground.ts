import { type PushTopic, isPushTopic } from './topics';

/** A push that arrived while a window of the site was visible. */
export type ForegroundPush = {
  kind: PushTopic;
  title: string;
  body: string;
  /** Where a tap leads, on this site. */
  url: string;
};

/** The part of the messaging SDK's `MessagePayload` we read. */
export type ForegroundPayload = {
  notification?: { title?: string; body?: string };
  data?: Record<string, string>;
};

/**
 * The push in a foreground payload, or null for anything we did not send
 * or that would lead off this site: a toast never sends anyone elsewhere,
 * as the service worker's click handler does not.
 */
export function parseForegroundPush(
  payload: ForegroundPayload,
  origin: string,
): ForegroundPush | null {
  const kind = payload.data?.kind;
  const title = payload.notification?.title;
  const url = payload.data?.url;
  if (!isPushTopic(kind) || !title || !url) {
    return null;
  }
  let target: URL;
  try {
    target = new URL(url, origin);
  } catch {
    return null;
  }
  if (target.origin !== origin) {
    return null;
  }
  return {
    kind,
    title,
    body: payload.notification?.body ?? '',
    url: target.href,
  };
}
