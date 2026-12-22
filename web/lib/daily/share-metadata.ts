import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import { feedImageUrl, feedSiteName, localizedUrl } from '@/lib/seo';
import type { Metadata } from 'next';
import { type DetailItem, itemTeaser, itemTitle } from './items';
import { newsItemPath } from './news-path';

// Previews show two or three lines; past this the text is cut at a word.
const MAX_DESCRIPTION = 300;

export const OG_IMAGE_SIZE = { width: 1200, height: 630 };

// next/og's own face draws Latin script only, and its renderer left to right.
const NOT_DRAWN: ReadonlySet<Locale> = new Set(['uk', 'ar']);

/** The language the chamber image is labelled in for a reader of `locale`:
 * their own, or English where the image cannot draw it. */
export function voteImageLocale(locale: Locale): Locale {
  return NOT_DRAWN.has(locale) ? 'en' : locale;
}

/** The chamber image, labelled in the language the link was shared in. */
export function voteImagePath(itemKey: string, locale: Locale): string {
  const path = `/api/og/feed/${encodeURIComponent(itemKey)}`;
  const drawn = voteImageLocale(locale);
  return drawn === DEFAULT_LOCALE ? path : `${path}?locale=${drawn}`;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** A vote shows its chamber, a debate the frame its card video opens on. */
export function previewImage(item: DetailItem, origin: string, locale: Locale) {
  if (item.kind === 'vote') {
    return {
      url: `${origin}${voteImagePath(item.key, locale)}`,
      ...OG_IMAGE_SIZE,
      alt: itemTitle(item),
    };
  }
  return { url: item.section.card_video?.poster_url ?? feedImageUrl(locale) };
}

/** The item's text for a preview or a search result: the text the detail
 * view opens with, cut to what a preview shows. */
export function itemDescription(
  item: DetailItem,
  fallbackDescription: string,
): string {
  const teaser = itemTeaser(item);
  return teaser ? truncate(teaser, MAX_DESCRIPTION) : fallbackDescription;
}

/**
 * What a messenger shows for a link to one feed item: its title, the text
 * the detail view opens with, and its picture. `og:url` is the item's own
 * page, which is what Facebook and WhatsApp re-read.
 */
export function itemShareMetadata(
  item: DetailItem,
  origin: string,
  fallbackDescription: string,
  locale: Locale = DEFAULT_LOCALE,
): Metadata {
  const title = itemTitle(item);
  const description = itemDescription(item, fallbackDescription);
  const image = previewImage(item, origin, locale);
  return {
    openGraph: {
      // Absolute, or the root layout's template appends the brand.
      title: { absolute: title },
      description,
      url: localizedUrl(newsItemPath(item.key), locale),
      siteName: feedSiteName(locale),
      type: 'article',
      publishedTime: item.digest.date,
      images: [image],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image.url],
    },
  };
}

/** What a messenger shows for a link to one sitting day: the day, and the
 * feed's own description. There is no `og:url`: Facebook and WhatsApp
 * re-read the page at that address, and Next writes a URL on `/` as the
 * bare origin, dropping the `?tag=` that makes this preview. */
export function dayShareMetadata(
  title: string,
  description: string,
  locale: Locale = DEFAULT_LOCALE,
): Metadata {
  const image = feedImageUrl(locale);
  return {
    openGraph: {
      title: { absolute: title },
      description,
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
