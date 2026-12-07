import { feedToDigests } from '@/lib/daily/editions';
import { buildFeed, rankFeed } from '@/lib/daily/feed';
import { DEFAULT_FILTER } from '@/lib/daily/filter';
import type { FeedItem, ParliamentFeed } from '@/lib/firebase/firebase.types';
import { isFreshEdition } from './schedule';

export type HotTopic = { date: string; item: FeedItem };

/**
 * The Hot Topic of the newest sitting day in `feed`, crowned by the same
 * ranking the feed on `/` uses, or null when that day has none (no counted
 * debate) or is no longer fresh. The ranking does not depend on language,
 * so German decides it and each subscriber gets the item in their own.
 */
export function newestHotTopic(
  feed: ParliamentFeed,
  now: Date,
): HotTopic | null {
  const digests = feedToDigests(feed, 'de');
  const newest = digests.reduce<string | null>(
    (max, digest) => (max === null || digest.date > max ? digest.date : max),
    null,
  );
  if (newest === null || !isFreshEdition(newest, now)) {
    return null;
  }
  const [day] = rankFeed(
    buildFeed([digests.filter((digest) => digest.date === newest)], null),
    DEFAULT_FILTER,
  );
  const itemId = day?.hot?.key;
  const item = feed.items.find((candidate) => candidate.id === itemId);
  return item ? { date: newest, item } : null;
}
