import { DEFAULT_LOCALE, type Locale, isLocale } from '@/i18n/locales';
import { getLinkedFeedDay } from '@/lib/firebase/firebase-server';
import { feedToDigests } from './editions';
import { buildFeed, rankFeed } from './feed';
import { DEFAULT_FILTER } from './filter';
import { type DetailItem, findItem } from './items';

/** The item a link names, read from its day's edition. */
export async function getLinkedItem(
  itemKey: string,
  locale: Locale,
): Promise<DetailItem | undefined> {
  const day = await getLinkedFeedDay(itemKey);
  return day ? findItem(feedToDigests(day, locale), itemKey) : undefined;
}

/** An item for its own page, with its heat ranked within its sitting day,
 * as the feed ranks it. */
export async function getNewsItem(
  itemKey: string,
  locale: Locale,
): Promise<
  { item: DetailItem; heat: number | undefined; locales: Locale[] } | undefined
> {
  const day = await getLinkedFeedDay(itemKey);
  if (!day) {
    return undefined;
  }
  const digests = feedToDigests(day, locale);
  const item = findItem(digests, itemKey);
  if (!item) {
    return undefined;
  }
  const [ranked] = rankFeed(buildFeed([digests], null), DEFAULT_FILTER);
  const stored = day.items.find((i) => i.id === itemKey);
  // The languages its texts are published in; German always.
  const locales = [
    DEFAULT_LOCALE,
    ...Object.keys(stored?.content ?? {}).filter(
      (l): l is Locale => isLocale(l) && l !== DEFAULT_LOCALE,
    ),
  ];
  return { item, heat: ranked?.heat.get(itemKey), locales };
}
