import DailyFeed from '@/components/daily/daily-feed';
import JsonLd from '@/components/seo/json-ld';
import { LOCALE_INFO, type Locale } from '@/i18n/locales';
import { feedToDigests } from '@/lib/daily/editions';
import { parseKindParam } from '@/lib/daily/filter';
import { getLinkedItem } from '@/lib/daily/linked-item';
import { getLocalPreviewDigests } from '@/lib/daily/local-preview';
import { BUNDESTAG_ENTITY, feedItemListJsonLd } from '@/lib/daily/news-jsonld';
import { parseStateParam } from '@/lib/daily/region';
import { parseDayParam } from '@/lib/daily/share';
import {
  dayShareMetadata,
  itemShareMetadata,
} from '@/lib/daily/share-metadata';
import { parseTopicsParam } from '@/lib/daily/topics';
import {
  getEditionDates,
  getGlossary,
  getLinkedFeedDayIn,
  getParliamentFeed,
  getSittingCalendar,
  getStimmtsContent,
  getStimmtsStatus,
} from '@/lib/firebase/firebase-server';
import type { DailyDigest, FeedPage } from '@/lib/firebase/firebase.types';
import { requestOrigin } from '@/lib/request-origin';
import {
  BASE_URL,
  ORGANIZATION_ID,
  WEBSITE_ID,
  feedImageUrl,
  feedSiteName,
  localeAlternates,
  localizedPath,
  localizedUrl,
  productionRobots,
  resolveLocale,
} from '@/lib/seo';
import { hasPuzzleToday } from '@/lib/stimmts/feed-entry';
import type { StimmtsStatus } from '@/lib/stimmts/status';
import { IS_EMBEDDED } from '@/lib/utils';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

type FeedCopy = { title: string; description: string; keywords: string };

async function feedCopy(locale: Locale): Promise<FeedCopy> {
  // The brand leads the title, so a search for Hallo Politik finds the feed.
  // A results page shows about 60 characters of a title and 155 of a
  // description, which the title fits.
  const t = await getTranslations({ locale, namespace: 'meta.feed' });
  return {
    title: t('title'),
    description: t('description'),
    keywords: t('keywords'),
  };
}

// What the page is about, as entities: a regularly updated collection of the
// Bundestag's debates and votes, published by wahl.chat, and the items it
// shows right now.
function pageJsonLd(
  locale: Locale,
  copy: FeedCopy,
  digests: readonly DailyDigest[],
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${BASE_URL}${localizedPath('/', locale)}#webpage`,
    name: copy.title,
    description: copy.description,
    url: localizedUrl('/', locale),
    inLanguage: locale,
    isPartOf: { '@id': WEBSITE_ID },
    publisher: { '@id': ORGANIZATION_ID },
    about: BUNDESTAG_ENTITY,
    keywords: copy.keywords,
    mainEntity: feedItemListJsonLd(digests, locale),
  };
}

function feedMetadata(locale: Locale, copy: FeedCopy): Metadata {
  const { title, description } = copy;
  const image = feedImageUrl(locale);
  return {
    title: { absolute: title },
    description,
    robots: productionRobots,
    alternates: localeAlternates('/', locale),
    openGraph: {
      // Absolute, or the root layout's template appends a second brand.
      title: { absolute: title },
      description,
      url: localizedUrl('/', locale),
      // This openGraph replaces the root layout's whole, image and site name
      // included.
      siteName: feedSiteName(locale),
      images: [image],
    },
    twitter: {
      title,
      description,
      images: [image],
    },
  };
}

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function dayTitle(locale: Locale, day: string): Promise<string> {
  const t = await getTranslations({ locale, namespace: 'feed' });
  const date = new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
  return t('dayTitle', { date });
}

/** A link with an item open previews as the item (whose `og:url` is its own
 * page), a shared day as the day, the feed itself as the feed. */
export async function generateMetadata({
  params,
  searchParams,
}: Props): Promise<Metadata> {
  const locale = resolveLocale((await params).locale);
  const copy = await feedCopy(locale);
  const metadata = feedMetadata(locale, copy);
  const { item: key, tag } = await searchParams;
  const item =
    typeof key === 'string' ? await getLinkedItem(key, locale) : undefined;
  const day = parseDayParam(tag);
  if (!item && day) {
    return {
      ...metadata,
      ...dayShareMetadata(
        await dayTitle(locale, day),
        copy.description,
        locale,
      ),
    };
  }
  if (!item) {
    return metadata;
  }
  return {
    ...metadata,
    ...itemShareMetadata(item, await requestOrigin(), copy.description, locale),
  };
}

const NO_FEED: FeedPage = {
  editions: [],
  items: [],
  from: null,
  hasOlder: false,
};

async function HomePage({ params, searchParams }: Props) {
  const locale = resolveLocale((await params).locale);
  const query = await searchParams;

  // Only the Bundestag is in the feed for now (see `DAILY_STATES`).
  const item = typeof query.item === 'string' ? query.item : undefined;
  const [
    copy,
    bundestag,
    previewDigests,
    linkedDay,
    calendar,
    editionDates,
    glossary,
    stimmtsStatus,
    stimmtsContent,
  ] = await Promise.all([
    feedCopy(locale),
    getParliamentFeed('bundestag', locale),
    getLocalPreviewDigests(),
    item ? getLinkedFeedDayIn(item, locale) : null,
    getSittingCalendar('bundestag'),
    getEditionDates('bundestag'),
    getGlossary(),
    getStimmtsStatus(),
    getStimmtsContent(),
  ]);
  // The page renders per request, so it can tell whether a puzzle runs
  // today. With none (before the launch, after the last puzzle) the server
  // draws no card, rather than one the browser would then remove.
  const stimmtsCardStatus: StimmtsStatus =
    stimmtsContent && hasPuzzleToday(stimmtsStatus, stimmtsContent, new Date())
      ? stimmtsStatus
      : { enabled: false };

  return (
    <>
      <JsonLd
        data={pageJsonLd(locale, copy, feedToDigests(bundestag, locale))}
      />
      <DailyFeed
        feeds={{
          bundestag,
          landtag_st: NO_FEED,
          landtag_bw: NO_FEED,
        }}
        previewDigests={previewDigests}
        initialStates={parseStateParam(query.land)}
        initialFilter={{
          topics: parseTopicsParam(query.themen),
          kinds: parseKindParam(query.inhalt),
        }}
        initialItem={item}
        initialDay={parseDayParam(query.tag)}
        linkedDay={linkedDay}
        calendar={calendar}
        editionDates={editionDates}
        glossary={glossary}
        opinionsEnabled={!IS_EMBEDDED}
        languageHintEnabled={!IS_EMBEDDED}
        stimmtsStatus={stimmtsCardStatus}
        stimmtsContent={stimmtsContent}
      />
    </>
  );
}

export default HomePage;
