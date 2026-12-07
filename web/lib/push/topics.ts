import { LOCALES, type Locale } from '@/i18n/locales';

/** What a reader can be notified about. A closed list on purpose: a topic
 * here is stored with the reader's push token, so nothing that says what
 * they think or which political subjects they follow belongs in it. */
export const PUSH_TOPICS = ['stimmts', 'hot_topic'] as const;
export type PushTopic = (typeof PUSH_TOPICS)[number];

export function isPushTopic(value: unknown): value is PushTopic {
  return PUSH_TOPICS.includes(value as PushTopic);
}

/** In list order, each once. */
export function normalizeTopics(topics: readonly PushTopic[]): PushTopic[] {
  return PUSH_TOPICS.filter((topic) => topics.includes(topic));
}

// FCM registration tokens are around 160 characters; the cap only keeps
// garbage out of the store.
const MAX_TOKEN_LENGTH = 1024;

export type SubscriptionUpsert = {
  token: string;
  topics: PushTopic[];
  locale: Locale;
  displayMode: 'standalone' | 'browser';
};

type Parsed<T> = { ok: true; data: T } | { ok: false; error: string };

function parseToken(value: unknown): string | null {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_TOKEN_LENGTH
    ? value
    : null;
}

/** `PUT /api/push/subscription`. At least one topic: no topics is a
 * `DELETE`, so the store never holds a token nobody asked to be pushed to. */
export function parseSubscriptionUpsert(
  body: unknown,
): Parsed<SubscriptionUpsert> {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid body' };
  }
  const record = body as Record<string, unknown>;
  const token = parseToken(record.token);
  if (!token) {
    return { ok: false, error: 'Invalid token' };
  }
  const topics = record.topics;
  if (
    !Array.isArray(topics) ||
    topics.length === 0 ||
    !topics.every(isPushTopic)
  ) {
    return { ok: false, error: 'Invalid topics' };
  }
  const locale = LOCALES.includes(record.locale as Locale)
    ? (record.locale as Locale)
    : null;
  if (!locale) {
    return { ok: false, error: 'Invalid locale' };
  }
  return {
    ok: true,
    data: {
      token,
      topics: normalizeTopics(topics),
      locale,
      displayMode:
        record.display_mode === 'standalone' ? 'standalone' : 'browser',
    },
  };
}

/** `DELETE /api/push/subscription`. */
export function parseSubscriptionDelete(body: unknown): Parsed<{
  token: string;
}> {
  const token =
    body && typeof body === 'object'
      ? parseToken((body as Record<string, unknown>).token)
      : null;
  return token
    ? { ok: true, data: { token } }
    : { ok: false, error: 'Invalid token' };
}
