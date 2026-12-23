import { NewsItemPage } from '@/components/daily/news-item-page';
import JsonLd from '@/components/seo/json-ld';
import type { Locale } from '@/i18n/locales';
import { itemTitle } from '@/lib/daily/items';
import { getNewsItem } from '@/lib/daily/linked-item';
import { newsArticleJsonLd } from '@/lib/daily/news-jsonld';
import { newsItemPath } from '@/lib/daily/news-path';
import {
  itemDescription,
  itemShareMetadata,
  previewImage,
} from '@/lib/daily/share-metadata';
import { getGlossary } from '@/lib/firebase/firebase-server';
import { requestOrigin } from '@/lib/request-origin';
import {
  BASE_URL,
  localeAlternates,
  productionRobots,
  resolveLocale,
} from '@/lib/seo';
import { IS_EMBEDDED } from '@/lib/utils';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';

type Props = {
  params: Promise<{ locale: string; itemId: string }>;
};

/** Without an item text of its own, a page reads as the feed. */
async function fallbackDescription(locale: Locale): Promise<string> {
  const t = await getTranslations({ locale, namespace: 'meta.feed' });
  return t('description');
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, itemId } = await params;
  const locale = resolveLocale(raw);
  const found = await getNewsItem(itemId, locale);
  if (!found) {
    return {};
  }
  const { item, locales } = found;
  const [t, fallback] = await Promise.all([
    getTranslations({ locale, namespace: 'meta.news' }),
    fallbackDescription(locale),
  ]);
  return {
    ...itemShareMetadata(item, await requestOrigin(), fallback, locale),
    title: { absolute: t('title', { headline: itemTitle(item) }) },
    description: itemDescription(item, fallback),
    robots: productionRobots,
    alternates: localeAlternates(newsItemPath(item.key), locale, locales),
  };
}

/** One debate or vote of the feed on its own page. */
async function NewsItemRoute({ params }: Props) {
  const { locale: raw, itemId } = await params;
  const locale = resolveLocale(raw);
  const [found, glossary, fallback] = await Promise.all([
    getNewsItem(itemId, locale),
    getGlossary(),
    fallbackDescription(locale),
  ]);
  if (!found) {
    notFound();
  }
  const { item, heat } = found;
  return (
    <>
      <JsonLd
        data={newsArticleJsonLd(
          item,
          locale,
          itemDescription(item, fallback),
          previewImage(item, BASE_URL, locale).url,
        )}
      />
      <NewsItemPage
        item={item}
        heat={heat}
        glossary={glossary}
        opinionsEnabled={!IS_EMBEDDED}
      />
    </>
  );
}

export default NewsItemRoute;
