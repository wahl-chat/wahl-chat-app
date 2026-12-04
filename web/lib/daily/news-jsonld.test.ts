import { describe, expect, it } from 'bun:test';
import type {
  DailyDigest,
  DigestSessionSection,
  DigestVote,
  ParliamentFeed,
} from '@/lib/firebase/firebase.types';
import feedFixture from '../../../firebase/firestore_data/emulator/feed.json';
import { feedToDigests } from './editions';
import { buildFeed, rankFeed } from './feed';
import { DEFAULT_FILTER } from './filter';
import type { DetailItem } from './items';
import { feedItemListJsonLd, newsArticleJsonLd } from './news-jsonld';

const FEED = feedFixture as unknown as ParliamentFeed;

const DIGEST: DailyDigest = {
  id: 'bundestag_2026-07-10',
  parliament: 'bundestag',
  parliament_name: 'Bundestag',
  region: 'DE',
  date: '2026-07-10',
  votes: [],
  session: {
    protocols: [
      {
        protocol_id: '21/90',
        pdf_url: 'https://dserver.bundestag.de/btp/21/21090.pdf',
      },
    ],
    sections: [],
  },
};

const SECTION: DigestSessionSection = {
  topic: 'economy_finance',
  headline: 'Debatte über Wohnungsbau',
  summary: 'Der Bundestag debattierte über Wohnungsbau.',
  agenda_items: [],
  citations: [],
  video_url: null,
  video_source_url: 'https://de.openparliament.tv/media?x=1',
};

const VOTE: DigestVote = {
  poll_id: 42,
  title: '',
  short_title: 'Bundeswehreinsatz verlängert',
  summary: 'Der Einsatz wird um ein Jahr verlängert.',
  topics: [],
  outcome: null,
  citation_url: 'https://www.abgeordnetenwatch.de/bundestag/abstimmungen/x',
  parties: [],
};

const debate: DetailItem = {
  kind: 'section',
  key: 'bundestag_2026-07-10_d90-top17',
  digest: DIGEST,
  section: SECTION,
};

const vote: DetailItem = {
  kind: 'vote',
  key: 'bundestag_2026-07-10_v42',
  digest: DIGEST,
  vote: VOTE,
};

describe('newsArticleJsonLd', () => {
  it('reports the debate on its own page, dated to the sitting', () => {
    const node = newsArticleJsonLd(debate, 'de', 'Text.', 'https://img');
    expect(node['@type']).toBe('NewsArticle');
    expect(node.headline).toBe('Debatte über Wohnungsbau');
    expect(node.url).toBe(
      'https://wahl.chat/news/bundestag_2026-07-10_d90-top17',
    );
    expect(node.mainEntityOfPage).toBe(node.url);
    expect(node.datePublished).toBe('2026-07-10');
    expect(node.description).toBe('Text.');
    expect(node.image).toEqual(['https://img']);
  });

  it('rests a debate on its protocol and its video', () => {
    expect(
      newsArticleJsonLd(debate, 'de', '', 'https://img').isBasedOn,
    ).toEqual([
      'https://dserver.bundestag.de/btp/21/21090.pdf',
      'https://de.openparliament.tv/media?x=1',
    ]);
  });

  it("rests a vote on its protocol and the vote's record", () => {
    expect(newsArticleJsonLd(vote, 'de', '', 'https://img').isBasedOn).toEqual([
      'https://dserver.bundestag.de/btp/21/21090.pdf',
      'https://www.abgeordnetenwatch.de/bundestag/abstimmungen/x',
    ]);
  });

  it('names no sources when there are none', () => {
    const bare: DetailItem = {
      ...vote,
      digest: { ...DIGEST, session: null },
      vote: { ...VOTE, citation_url: null },
    } as DetailItem;
    expect(newsArticleJsonLd(bare, 'de', '', 'https://img')).not.toHaveProperty(
      'isBasedOn',
    );
  });

  it("points at the page in the reader's language", () => {
    const node = newsArticleJsonLd(vote, 'en', '', 'https://img');
    expect(node.url).toBe('https://wahl.chat/en/news/bundestag_2026-07-10_v42');
    expect(node.inLanguage).toBe('en');
  });
});

/** Every item a card is drawn for, as the feed ranks the days. */
function cardKeys(digests: DailyDigest[]): string[] {
  return rankFeed(buildFeed([digests], null), DEFAULT_FILTER).flatMap((day) =>
    [
      day.hot?.key,
      day.match?.key,
      ...day.blocks.flatMap((b) => [
        ...b.sections.map((s) => s.key),
        ...b.votes.map((v) => v.key),
      ]),
    ].filter((key): key is string => Boolean(key)),
  );
}

function listedKeys(list: ReturnType<typeof feedItemListJsonLd>): string[] {
  return list.itemListElement.map(({ url }) =>
    decodeURIComponent(url.replace('https://wahl.chat/news/', '')),
  );
}

describe('feedItemListJsonLd', () => {
  it('names exactly the items the feed draws cards for', () => {
    const digests = feedToDigests(FEED, 'de');
    const list = feedItemListJsonLd(digests, 'de');
    expect(listedKeys(list).sort()).toEqual(cardKeys(digests).sort());
    expect(list.numberOfItems).toBe(list.itemListElement.length);
    expect(list.itemListElement.map((e) => e.position)).toEqual(
      list.itemListElement.map((_, i) => i + 1),
    );
  });

  it('drops a retracted item, as the feed does', () => {
    const gone = FEED.editions[0].item_ids[0];
    const feed: ParliamentFeed = {
      editions: FEED.editions,
      items: FEED.items.map((i) =>
        i.id === gone ? { ...i, status: 'retracted' } : i,
      ),
    };
    const digests = feedToDigests(feed, 'de');
    const listed = listedKeys(feedItemListJsonLd(digests, 'de'));
    expect(listed).not.toContain(gone);
    expect(listed.sort()).toEqual(cardKeys(digests).sort());
  });

  it("names each item by its headline in the page's language", () => {
    const digests = feedToDigests(FEED, 'en');
    const [first] = feedItemListJsonLd(digests, 'en').itemListElement;
    const [section] = digests[0].session?.sections ?? [];
    expect(first.name).toBe(section.headline);
    expect(first.url.startsWith('https://wahl.chat/en/news/')).toBe(true);
  });
});
