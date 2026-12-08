import { describe, expect, it } from 'bun:test';
import { feedToDigests } from '@/lib/daily/editions';
import { buildFeed, rankFeed } from '@/lib/daily/feed';
import { DEFAULT_FILTER } from '@/lib/daily/filter';
import type { ParliamentFeed } from '@/lib/firebase/firebase.types';
import feedFixture from '../../../firebase/firestore_data/emulator/feed.json';
import { newestHotTopic } from './hot-topic';

const FEED = feedFixture as unknown as ParliamentFeed;
const NEWEST = '2026-07-10';

describe('newestHotTopic', () => {
  it('is the debate the feed crowns on the newest sitting day', () => {
    const hot = newestHotTopic(FEED, new Date(`${NEWEST}T10:00:00Z`));
    const [day] = rankFeed(
      buildFeed([feedToDigests(FEED, 'de')], null),
      DEFAULT_FILTER,
    );
    expect(day.date).toBe(NEWEST);
    expect(hot?.date).toBe(NEWEST);
    expect(hot?.item.id).toBe(day.hot?.key as string);
  });

  it('is nothing once the day is no longer news', () => {
    expect(newestHotTopic(FEED, new Date('2026-07-20T10:00:00Z'))).toBeNull();
  });

  it('is nothing for an empty feed', () => {
    expect(newestHotTopic({ editions: [], items: [] }, new Date())).toBeNull();
  });
});
