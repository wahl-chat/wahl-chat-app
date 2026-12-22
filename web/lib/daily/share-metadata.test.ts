import { describe, expect, it } from 'bun:test';
import type {
  DailyDigest,
  DigestSessionSection,
  DigestVote,
} from '@/lib/firebase/firebase.types';
import type { DetailItem } from './items';
import {
  dayShareMetadata,
  itemShareMetadata,
  voteImagePath,
} from './share-metadata';

const ORIGIN = 'https://dev.wahl.chat';
const FALLBACK = 'Debatten und Abstimmungen.';
const FEED_IMAGE = 'https://wahl.chat/images/hallo-politik/og_de.png';

const DIGEST: DailyDigest = {
  id: 'bundestag_2026-07-10',
  parliament: 'bundestag',
  parliament_name: 'Bundestag',
  region: 'DE',
  date: '2026-07-10',
  votes: [],
  session: null,
};

const SECTION: DigestSessionSection = {
  topic: 'economy_finance',
  headline: 'Debatte über Wohnungsbau',
  summary: 'Der Bundestag debattierte über Wohnungsbau.',
  agenda_items: [],
  citations: [],
  video_url: null,
};

const VOTE: DigestVote = {
  poll_id: 1,
  title: '',
  short_title: 'Bundeswehreinsatz verlängert',
  summary: 'Der Einsatz wird um ein Jahr verlängert.',
  topics: ['health_care'],
  outcome: null,
  citation_url: null,
  parties: [],
};

const voteItem: DetailItem = {
  kind: 'vote',
  key: 'bundestag_2026-07-10_v42',
  digest: DIGEST,
  vote: VOTE,
};

function debate(section: Partial<DigestSessionSection>): DetailItem {
  return {
    kind: 'section',
    key: 'bundestag_2026-07-10_d90-top17',
    digest: DIGEST,
    section: { ...SECTION, ...section },
  };
}

function imageUrl(
  item: DetailItem,
  locale: 'de' | 'en' = 'de',
): string | undefined {
  const images = itemShareMetadata(item, ORIGIN, FALLBACK, locale).openGraph
    ?.images;
  const [first] = Array.isArray(images) ? images : [images];
  if (!first) {
    return undefined;
  }
  return typeof first === 'string' || first instanceof URL
    ? String(first)
    : String(first.url);
}

describe('itemShareMetadata', () => {
  it("leads with the vote's title and its Worum-ging-es text", () => {
    const { openGraph, twitter } = itemShareMetadata(
      voteItem,
      ORIGIN,
      FALLBACK,
    );
    expect(openGraph?.title).toEqual({
      absolute: 'Bundeswehreinsatz verlängert',
    });
    expect(openGraph?.description).toBe(
      'Der Einsatz wird um ein Jahr verlängert.',
    );
    expect(twitter?.title).toBe('Bundeswehreinsatz verlängert');
  });

  it("shows a vote's chamber, drawn by this deployment", () => {
    expect(imageUrl(voteItem)).toBe(
      'https://dev.wahl.chat/api/og/feed/bundestag_2026-07-10_v42',
    );
  });

  it('labels the chamber in the language the link was shared in', () => {
    const images = itemShareMetadata(voteItem, ORIGIN, FALLBACK, 'en').openGraph
      ?.images;
    const [first] = Array.isArray(images) ? images : [images];
    expect(
      first && typeof first === 'object' && 'url' in first && first.url,
    ).toBe(
      'https://dev.wahl.chat/api/og/feed/bundestag_2026-07-10_v42?locale=en',
    );
  });

  it("leads with the debate's headline and the text under it", () => {
    const { openGraph } = itemShareMetadata(debate({}), ORIGIN, FALLBACK);
    expect(openGraph?.title).toEqual({ absolute: 'Debatte über Wohnungsbau' });
    expect(openGraph?.description).toBe(
      'Der Bundestag debattierte über Wohnungsbau.',
    );
  });

  it("shows a debate's video poster", () => {
    const card_video = {
      video_url: 'https://example.org/v.mp4',
      start: 12,
      poster_url: 'https://storage.example.org/poster.webp',
      speaker: null,
      party_name: null,
    };
    expect(imageUrl(debate({ card_video }))).toBe(
      'https://storage.example.org/poster.webp',
    );
  });

  it('falls back to the feed image for a debate without a poster', () => {
    expect(imageUrl(debate({}))).toBe(FEED_IMAGE);
    expect(imageUrl(debate({}), 'en')).toBe(
      'https://wahl.chat/images/hallo-politik/og_en.png',
    );
    const card_video = {
      video_url: 'https://example.org/v.mp4',
      start: 0,
      poster_url: null,
      speaker: null,
      party_name: null,
    };
    expect(imageUrl(debate({ card_video }))).toBe(FEED_IMAGE);
  });

  it('cuts a long text at a word', () => {
    const summary = `${'Wort '.repeat(100)}Ende`;
    const description = itemShareMetadata(debate({ summary }), ORIGIN, FALLBACK)
      .openGraph?.description;
    expect(description?.length).toBeLessThanOrEqual(300);
    expect(description?.endsWith('Wort…')).toBe(true);
  });

  it('uses the feed description when the item has no text', () => {
    expect(
      itemShareMetadata(debate({ summary: '' }), ORIGIN, FALLBACK).openGraph
        ?.description,
    ).toBe(FALLBACK);
  });

  it("points og:url at the item's own page, in the shared language", () => {
    expect(itemShareMetadata(voteItem, ORIGIN, FALLBACK).openGraph?.url).toBe(
      `https://wahl.chat/news/${voteItem.key}`,
    );
    expect(
      itemShareMetadata(voteItem, ORIGIN, FALLBACK, 'en').openGraph?.url,
    ).toBe(`https://wahl.chat/en/news/${voteItem.key}`);
  });
});

describe('site name', () => {
  it('shares items and days as Hallo Politik, in the shared language', () => {
    expect(
      itemShareMetadata(voteItem, ORIGIN, FALLBACK).openGraph,
    ).toMatchObject({ siteName: 'Hallo Politik' });
    expect(
      itemShareMetadata(voteItem, ORIGIN, FALLBACK, 'en').openGraph,
    ).toMatchObject({ siteName: 'Hello Politik' });
    expect(dayShareMetadata('Tag', FALLBACK, 'en').openGraph).toMatchObject({
      siteName: 'Hello Politik',
      images: ['https://wahl.chat/images/hallo-politik/og_en.png'],
    });
  });
});

describe('the chamber image', () => {
  it("is labelled in the reader's language where it can draw it", () => {
    expect(voteImagePath('v1', 'de')).toBe('/api/og/feed/v1');
    expect(voteImagePath('v1', 'pl')).toBe('/api/og/feed/v1?locale=pl');
    expect(voteImagePath('v1', 'tr')).toBe('/api/og/feed/v1?locale=tr');
  });

  it('falls back to English for scripts its face cannot draw', () => {
    expect(voteImagePath('v1', 'uk')).toBe('/api/og/feed/v1?locale=en');
    expect(voteImagePath('v1', 'ar')).toBe('/api/og/feed/v1?locale=en');
  });
});
