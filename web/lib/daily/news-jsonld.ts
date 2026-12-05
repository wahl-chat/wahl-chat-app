import type { Locale } from '@/i18n/locales';
import type { DailyDigest } from '@/lib/firebase/firebase.types';
import { ORGANIZATION_ID, WEBSITE_ID, localizedUrl } from '@/lib/seo';
import {
  type DetailItem,
  itemTitle,
  sectionItems,
  videoSourceUrl,
  voteItems,
} from './items';
import { newsItemPath } from './news-path';

/** What every debate and vote is about. */
export const BUNDESTAG_ENTITY = {
  '@type': 'GovernmentOrganization',
  name: 'Deutscher Bundestag',
  url: 'https://www.bundestag.de',
  sameAs: 'https://de.wikipedia.org/wiki/Deutscher_Bundestag',
};

export function newsItemUrl(key: string, locale: Locale): string {
  return localizedUrl(newsItemPath(key), locale);
}

/** The primary sources an item rests on: the plenary protocol, the video of
 * the debate, the vote's record. */
function itemSources(item: DetailItem): string[] {
  const protocols = (item.digest.session?.protocols ?? []).flatMap((p) =>
    p.pdf_url ? [p.pdf_url] : [],
  );
  const own =
    item.kind === 'vote'
      ? [item.vote.citation_url]
      : [videoSourceUrl(item.section, item.digest)];
  return [...protocols, ...own].filter((url): url is string => Boolean(url));
}

/**
 * The item's page as a news article: what it reports, when the sitting was,
 * and the sources it rests on, so search engines and answer engines can cite
 * the page and follow it to the record.
 */
export function newsArticleJsonLd(
  item: DetailItem,
  locale: Locale,
  description: string,
  image: string,
) {
  const url = newsItemUrl(item.key, locale);
  const sources = itemSources(item);
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    '@id': `${url}#article`,
    headline: itemTitle(item),
    description,
    url,
    mainEntityOfPage: url,
    datePublished: item.digest.date,
    inLanguage: locale,
    image: [image],
    isPartOf: { '@id': WEBSITE_ID },
    publisher: { '@id': ORGANIZATION_ID },
    author: { '@id': ORGANIZATION_ID },
    about: BUNDESTAG_ENTITY,
    ...(sources.length > 0 && { isBasedOn: sources }),
  };
}

/**
 * The items a feed page shows, newest day first, each with its own page.
 * Built from the same digests the cards are drawn from, so the list names
 * exactly the items on the page.
 */
export function feedItemListJsonLd(
  digests: readonly DailyDigest[],
  locale: Locale,
) {
  const items = digests.flatMap((digest) => [
    ...sectionItems(digest),
    ...voteItems(digest),
  ]);
  return {
    '@type': 'ItemList',
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: newsItemUrl(item.key, locale),
      name: itemTitle(item),
    })),
  };
}
