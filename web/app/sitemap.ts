import { LOCALES, LOCALE_INFO, type Locale } from '@/i18n/locales';
import { newsItemPath } from '@/lib/daily/news-path';
import { electionContexts, isUpcomingElection } from '@/lib/elections';
import { getContexts, getEditionItemIds } from '@/lib/firebase/firebase-server';
import { GENERAL_CHAT_PATH, HREFLANG_LOCALES, localizedUrl } from '@/lib/seo';
import type { MetadataRoute } from 'next';

type SitemapEntry = MetadataRoute.Sitemap[number];
type PageEntry = Omit<SitemapEntry, 'url' | 'alternates'> & {
  path: string;
  /** The languages the page has; every one when unset. */
  locales?: readonly Locale[];
};

/**
 * One entry per language version, each listing every version (itself
 * included) as an alternate — the shape search engines expect for hreflang in
 * a sitemap. A version without an hreflang (Einfache Sprache) is listed but
 * names no alternates: it would claim to be a second German page.
 */
function withLanguageVersions({
  path,
  locales = LOCALES,
  ...rest
}: PageEntry): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(
    HREFLANG_LOCALES.filter((locale) => locales.includes(locale)).map(
      (locale) => [LOCALE_INFO[locale].hreflang, localizedUrl(path, locale)],
    ),
  );
  return locales.map((locale) => ({
    ...rest,
    url: localizedUrl(path, locale),
    ...(LOCALE_INFO[locale].hreflang ? { alternates: { languages } } : {}),
  }));
}

// Without this the route is prerendered at build time (confirmed: the build
// marks /sitemap.xml as Static), so a newly seeded election or a new feed day
// would not appear until the next deploy. Neither read uses a dynamic API of
// its own, so nothing else opts this route out. The feed's read is also
// tagged `feed`, so the feed job's cache bust renews the sitemap with it.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date().toISOString();

  const [allContexts, editions] = await Promise.all([
    getContexts(),
    getEditionItemIds('bundestag'),
  ]);
  const contexts = electionContexts(allContexts ?? []);
  if (contexts.length === 0) {
    // Intentional fallback: if no contexts are available, the sitemap only includes static pages.
    console.warn(
      'sitemap(): getContexts() returned no contexts; generating sitemap with static pages only.',
    );
  }

  // Only indexable pages belong here. /topics is deliberately excluded: it is
  // context-less and not tied to a current election. The swiper, session, share
  // and agent routes are noindex by design and must never be listed; of the
  // session routes only the empty general chat is listed.
  const staticPages: PageEntry[] = [
    { path: '/', lastModified: now, changeFrequency: 'daily', priority: 1 },
    {
      path: '/election-chat',
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.9,
    },
    {
      path: GENERAL_CHAT_PATH,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 0.8,
    },
    {
      path: '/stimmts',
      lastModified: now,
      changeFrequency: 'daily',
      priority: 0.8,
    },
    {
      path: '/how-to',
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      path: '/about-us',
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
  ];

  const contextPages: PageEntry[] = [];

  for (const context of contexts) {
    const id = context.context_id;

    // A concluded election is an archive: still worth indexing, but claiming it
    // changes daily at near-top priority just burns crawl budget.
    const isUpcoming = isUpcomingElection(context);
    const changeFrequency = isUpcoming ? 'daily' : 'yearly';
    const priority = isUpcoming ? 0.9 : 0.4;

    contextPages.push({
      path: `/${id}`,
      lastModified: now,
      changeFrequency,
      priority,
    });

    contextPages.push({
      path: `/${id}/sources`,
      lastModified: now,
      changeFrequency: isUpcoming ? 'weekly' : 'yearly',
      priority: isUpcoming ? 0.7 : 0.3,
    });
  }

  // One page per debate and vote. A sitting is reported once; later runs
  // only correct it, so the day it was held is a fair last-modified date.
  // Only in the languages an item is published in: an untranslated one
  // would serve German under a Polish URL.
  const newsPages: PageEntry[] = editions.flatMap(
    ({ date, itemIds, itemLocales }) =>
      itemIds.map((id) => ({
        path: newsItemPath(id),
        locales: itemLocales[id],
        lastModified: date,
        changeFrequency: 'monthly' as const,
        priority: 0.6,
      })),
  );

  return [...staticPages, ...contextPages, ...newsPages].flatMap(
    withLanguageVersions,
  );
}
