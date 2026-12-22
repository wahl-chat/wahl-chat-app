import { describe, expect, it } from 'bun:test';
import type { Locale } from '@/i18n/locales';
import type { ParliamentFeed } from '@/lib/firebase/firebase.types';
import feedFixture from '../../../firebase/firestore_data/emulator/feed.json';
import { feedToDigests } from './editions';
import { buildFeed, rankFeed } from './feed';
import { forList, inLocale } from './feed-projection';
import { DEFAULT_FILTER } from './filter';
import { sectionItems, voteItems } from './items';
import { procedureMarker } from './procedures';

const FEED = feedFixture as unknown as ParliamentFeed;

function listed(locale: Locale): ParliamentFeed {
  return { ...FEED, items: FEED.items.map((i) => forList(i, locale)) };
}

/** Everything a card draws or ranks by, per item. */
function cards(feed: ParliamentFeed, locale: Locale) {
  const digests = feedToDigests(feed, locale);
  const [day] = rankFeed(buildFeed([digests], null), DEFAULT_FILTER);
  return digests.flatMap((digest) => [
    ...sectionItems(digest).map(({ key, section }) => ({
      key,
      headline: section.headline,
      teaser: section.summary,
      // The card underlines terms in its teaser only.
      terms: section.terms?.filter((t) => section.summary?.includes(t.surface)),
      topics: section.topics,
      card_video: section.card_video,
      video_url: section.video_url,
      heat: day?.heat.get(key),
      marker: procedureMarker(
        digest.date,
        section.procedures,
        undefined,
        locale,
      ),
    })),
    ...voteItems(digest).map(({ key, vote }) => ({
      key,
      // The vote card's fields; the rest is the detail's.
      vote: {
        ...vote,
        procedures: undefined,
        key_points: undefined,
        positions: undefined,
        suggested_questions: undefined,
        suggested_answers: undefined,
        speaker_roles: undefined,
        terms: vote.terms?.filter((t) => vote.summary?.includes(t.surface)),
      },
      marker: procedureMarker(digest.date, vote.procedures, vote.title, locale),
    })),
  ]);
}

describe('the feed list', () => {
  for (const locale of ['de', 'en', 'pl'] as const) {
    it(`draws every card as the whole item does (${locale})`, () => {
      expect(cards(listed(locale), locale)).toEqual(cards(FEED, locale));
    });
  }

  it('carries a fraction of the whole items', () => {
    const size = (feed: ParliamentFeed) => JSON.stringify(feed.items).length;
    expect(size(listed('en'))).toBeLessThan(size(FEED) * 0.5);
  });

  it('marks its items so the detail reads them whole', () => {
    expect(listed('de').items.every((i) => i.detail_omitted)).toBe(true);
  });
});

describe('an item in one language', () => {
  it('keeps its own language whole and German only as the fallback', () => {
    const [item] = FEED.items.filter((i) => i.content.en);
    const english = inLocale(item, 'en');
    expect(Object.keys(english.content).sort()).toEqual(['de', 'en']);
    expect(english.content.en).toEqual(item.content.en);
    expect(english.content.de.key_points).toEqual([]);
  });

  it('is German whole where the item has no translation yet', () => {
    const [item] = FEED.items;
    const polish = inLocale(item, 'pl');
    expect(Object.keys(polish.content)).toEqual(['de']);
    expect(polish.content.de).toEqual(item.content.de);
  });

  it('keeps only its own language of a procedure', () => {
    for (const item of FEED.items) {
      for (const p of inLocale(item, 'en').procedures ?? []) {
        expect(Object.keys(p.translations ?? {})).not.toContain('pl');
      }
    }
  });
});
