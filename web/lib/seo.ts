import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_INFO,
  type Locale,
  isLocale,
} from '@/i18n/locales';
import { wordmarkPreviewPath } from '@/lib/daily/hallo-politik';
import type { Context } from '@/lib/firebase/firebase.types';
import { IS_EMBEDDED, formatDate } from '@/lib/utils';
import arMessages from '@/messages/ar';
import deMessages from '@/messages/de';
import deSimpleMessages from '@/messages/de-simple';
import enMessages from '@/messages/en';
import plMessages from '@/messages/pl';
import trMessages from '@/messages/tr';
import ukMessages from '@/messages/uk';
import type { Metadata } from 'next';
import { createTranslator } from 'next-intl';

export const BASE_URL = 'https://wahl.chat';

/** The link-preview image of every page that has no picture of its own. */
export const LOGO_IMAGE_URL = `${BASE_URL}/images/logo.webp`;

// VERCEL_ENV is injected by Vercel and is 'production' only on production
// deployments, so previews and local dev stay noindex without depending on a
// manually configured variable.
//
// The embed deployment (embed.wahl.chat) serves the same routes from the same
// codebase, so without the IS_EMBEDDED check it is a full duplicate of the site
// competing with wahl.chat for every URL.
export const IS_INDEXABLE =
  process.env.VERCEL_ENV === 'production' && !IS_EMBEDDED;

export const productionRobots = IS_INDEXABLE
  ? 'index, follow'
  : 'noindex, nofollow';

// Stable node identifiers so every page references one Organization and one
// WebSite entity instead of re-declaring detached copies of them.
export const ORGANIZATION_ID = `${BASE_URL}/#organization`;
export const WEBSITE_ID = `${BASE_URL}/#website`;

/** The `[locale]` route param, narrowed; anything unknown reads as German. */
export function resolveLocale(value: string | undefined): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** `/chat` in `en` → `/en/chat`. German keeps its unprefixed URLs. */
export function localizedPath(path: string, locale: Locale): string {
  const { prefix } = LOCALE_INFO[locale];
  if (!prefix) {
    return path;
  }
  return path === '/' ? prefix : `${prefix}${path}`;
}

/** The locales search engines get an hreflang for; see `LOCALE_INFO`. */
export const HREFLANG_LOCALES = LOCALES.filter(
  (locale) => LOCALE_INFO[locale].hreflang !== null,
);

/** Absolute URL of `path` in `locale`; the German home page stays the bare
 * origin, as it has always been advertised. */
export function localizedUrl(path: string, locale: Locale): string {
  const localized = localizedPath(path, locale);
  return localized === '/' ? BASE_URL : `${BASE_URL}${localized}`;
}

/**
 * Canonical plus hreflang for an indexable page. The canonical points at the
 * page's own language, so an English page is not folded into its German
 * twin, and `x-default` sends readers of any other language to German, the
 * site's primary audience. A page that exists only in `available` names only
 * those, and one opened in another language (showing German there) points
 * its canonical at the German page.
 */
export function localeAlternates(
  path: string,
  locale: Locale = DEFAULT_LOCALE,
  available: readonly Locale[] = LOCALES,
): NonNullable<Metadata['alternates']> {
  const own = available.includes(locale) ? locale : DEFAULT_LOCALE;
  return {
    canonical: localizedPath(path, own),
    languages: {
      ...Object.fromEntries(
        HREFLANG_LOCALES.filter((l) => available.includes(l)).map((l) => [
          LOCALE_INFO[l].hreflang,
          localizedPath(path, l),
        ]),
      ),
      'x-default': localizedPath(path, DEFAULT_LOCALE),
    },
  };
}

// Synchronous on purpose: these helpers are spread into metadata objects by
// callers that do not await them, so they read the catalogs directly instead
// of going through the request-scoped getTranslations().
// Typed as German's shape: the catalogs test holds every locale to it, and a
// union of seven catalog types is too deep for the translator's key types.
const CATALOGS: Record<Locale, typeof deMessages> = {
  de: deMessages,
  'de-simple': deSimpleMessages,
  en: enMessages,
  pl: plMessages,
  tr: trMessages,
  uk: ukMessages,
  ar: arMessages,
};

function metaTranslator(locale: Locale) {
  return createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'meta.context',
  });
}

/** The feed, its days and its items share as Hallo Politik, in the reader's
 * language; the rest of the site shares as wahl.chat. */
export function feedSiteName(locale: Locale): string {
  return createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'nav',
  })('feedBrand');
}

/** The feed's link-preview image: the Hallo Politik wordmark, 1200×630. */
export function feedImageUrl(locale: Locale): string {
  return `${BASE_URL}${wordmarkPreviewPath(locale)}`;
}

/** The address the general chat is linked and indexed under. */
export const GENERAL_CHAT_PATH = '/chat';

// Each of these turns the general chat into one question or conversation:
// user-generated, with an unbounded URL space, so never indexable.
const CHAT_QUERY_PARAMS = [
  'session_id',
  'party_id',
  'q',
  'prefill',
  'feed_item',
  'procedure',
  'poll_id',
  'preset',
] as const;

/** Whether a general chat URL is the empty chat itself, the one page of it
 * that search engines may list. Other parameters (utm_*) leave it the same
 * page; the canonical folds them in. */
export function isGeneralChatEntry(
  searchParams: Record<string, unknown>,
): boolean {
  return CHAT_QUERY_PARAMS.every((key) => searchParams[key] === undefined);
}

/**
 * Metadata of the general chat's session page. Its title is absolute: the
 * context layout's plain title in between drops the root template.
 */
export function generalChatMetadata(
  locale: Locale,
  { indexable }: { indexable: boolean },
): Metadata {
  const t = createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'meta.generalChat',
  });
  const title = `${t('title')} | wahl.chat`;
  const description = t('description');

  return {
    title: { absolute: title },
    description,
    ...(indexable
      ? {
          robots: productionRobots,
          alternates: localeAlternates(GENERAL_CHAT_PATH, locale),
        }
      : { robots: 'noindex' }),
    // Replaces the context layout's, which points at the context's URL.
    openGraph: {
      title: { absolute: title },
      description,
      url: localizedUrl(GENERAL_CHAT_PATH, locale),
      siteName: 'wahl.chat',
      images: [LOGO_IMAGE_URL],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [LOGO_IMAGE_URL],
    },
  };
}

type ContextMetadataOptions = {
  /** Already translated page name shown before the context name, e.g. 'Quellen'. */
  pageSuffix?: string;
  /** Sub-path under the context, e.g. 'sources'. */
  path?: string;
  locale?: Locale;
};

function buildContextUrlPath(context: Context, path?: string): string {
  return `/${context.context_id}${path ? `/${path}` : ''}`;
}

/**
 * Canonical and hreflang for an indexable context page.
 *
 * Deliberately not part of buildContextMetadata: that helper is called from
 * app/[contextId]/layout.tsx, and Next merges metadata field-by-field down the
 * tree, so a canonical set there would be inherited by the noindex /session,
 * /swiper and /share routes. Emit it from the page instead.
 */
export function buildContextCanonical(
  contextId: string,
  path?: string,
  locale: Locale = DEFAULT_LOCALE,
): Metadata {
  return {
    alternates: localeAlternates(
      `/${contextId}${path ? `/${path}` : ''}`,
      locale,
    ),
  };
}

export function buildContextMetadata(
  context: Context,
  { pageSuffix, path, locale = DEFAULT_LOCALE }: ContextMetadataOptions = {},
): Metadata {
  const t = metaTranslator(locale);
  const title = pageSuffix
    ? t('pageTitle', { page: pageSuffix, name: context.name })
    : t('title', { name: context.name });

  // context.date is a Date at runtime (see getContext in firebase-server.ts),
  // so it must not be treated as a string here.
  const electionDate = formatDate(context.date, locale);

  const description = electionDate
    ? t('descriptionWithDate', { name: context.name, date: electionDate })
    : t('descriptionWithoutDate', { location: context.location_name });

  return {
    title,
    description,
    robots: productionRobots,
    openGraph: {
      title,
      description,
      url: localizedUrl(buildContextUrlPath(context, path), locale),
    },
    twitter: {
      title,
      description,
    },
  };
}

export function buildContextJsonLd(
  context: Context,
  path?: string,
  locale: Locale = DEFAULT_LOCALE,
) {
  const t = metaTranslator(locale);
  const electionDate = formatDate(context.date, locale);
  const url = localizedUrl(buildContextUrlPath(context, path), locale);

  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    name: `${context.name} – wahl.chat`,
    description: electionDate
      ? t('jsonLdDescriptionWithDate', {
          name: context.name,
          location: context.location_name,
          date: electionDate,
        })
      : t('jsonLdDescriptionWithoutDate', {
          location: context.location_name,
        }),
    url,
    inLanguage: locale,
    isPartOf: { '@id': WEBSITE_ID },
  };
}

/**
 * FAQPage mainEntity nodes.
 *
 * Worth stating plainly: Google restricted FAQ rich results to authoritative
 * government and health sites in August 2023, so this will not produce a rich
 * snippet for wahl.chat. It is kept as entity data — Bing still renders it,
 * and answer engines consume it. The reason the FAQ earns its place on / is
 * that the answers are real crawlable text, not this markup.
 *
 * The text passed in must be the text the page actually shows: structured data
 * describing hidden content is a policy violation, which is also why the FAQ
 * uses <details> rather than an accordion that unmounts closed answers.
 */
export function buildFaqPageMainEntity(
  items: { question: string; answer: string }[],
) {
  return items.map(({ question, answer }) => ({
    '@type': 'Question',
    name: question,
    acceptedAnswer: {
      '@type': 'Answer',
      text: answer,
    },
  }));
}
