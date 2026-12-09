import type { PushTopic } from './topics';

/**
 * One notification as we mean it, before it becomes an FCM message. iOS
 * shows only the app icon, title and body; Android also shows the image and
 * the buttons, so everything that matters goes into title and body.
 */
export type PushMessage = {
  kind: PushTopic;
  title: string;
  body: string;
  /** Site path the tap opens, with `via=push` so the page can count it. */
  path: string;
  /** Absolute URL of a large picture; Android only. */
  image?: string;
  actions: { action: 'open' | 'later'; title: string }[];
};

// Longer texts are cut by iOS mid-word; cutting them here keeps the cut at
// a word and marks it.
export const TITLE_MAX = 40;
export const BODY_MAX = 110;

export function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) {
    return clean;
  }
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  // A single long word is cut where it must be rather than dropped.
  const head = space > max / 2 ? cut.slice(0, space) : cut;
  return `${head.replace(/[\s,.;:–-]+$/, '')}…`;
}

export const OPENED_PARAM = 'via';
export const OPENED_VALUE = 'push';

function withOpenedParam(path: string, kind: PushTopic): string {
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}${OPENED_PARAM}=${OPENED_VALUE}-${kind}`;
}

/** The kind a `via` value names, or null for any other visit. */
export function openedKind(value: string | null): PushTopic | null {
  if (value === `${OPENED_VALUE}-stimmts`) return 'stimmts';
  if (value === `${OPENED_VALUE}-hot_topic`) return 'hot_topic';
  return null;
}

export type StimmtsTexts = { title: string; body: string; play: string };

/** Today's puzzle. `texts.body` already names it ("Heute: …"). */
export function stimmtsMessage(texts: StimmtsTexts): PushMessage {
  return {
    kind: 'stimmts',
    title: clip(texts.title, TITLE_MAX),
    body: clip(texts.body, BODY_MAX),
    path: withOpenedParam('/stimmts', 'stimmts'),
    actions: [{ action: 'open', title: texts.play }],
  };
}

export type HotTopicTexts = {
  title: string;
  headline: string;
  read: string;
  later: string;
};

export function hotTopicMessage(
  texts: HotTopicTexts,
  itemId: string,
  posterUrl: string | null,
): PushMessage {
  return {
    kind: 'hot_topic',
    title: clip(texts.title, TITLE_MAX),
    body: clip(texts.headline, BODY_MAX),
    path: withOpenedParam(`/?item=${encodeURIComponent(itemId)}`, 'hot_topic'),
    ...(posterUrl ? { image: posterUrl } : {}),
    actions: [
      { action: 'open', title: texts.read },
      { action: 'later', title: texts.later },
    ],
  };
}
