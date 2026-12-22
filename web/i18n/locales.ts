/**
 * The one list of languages the site speaks. Routing, the language selector,
 * date formatting, hreflang and the sitemap all read from here, so adding a
 * language starts with one entry below (plus its `messages/{code}/` catalog).
 */

export const LOCALES = [
  'de',
  'de-simple',
  'en',
  'pl',
  'tr',
  'uk',
  'ar',
] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'de';

/** Set by the language selector; the middleware sends prefix-less visits to
 * the chosen language. */
export const LOCALE_COOKIE = 'NEXT_LOCALE';

type LocaleInfo = {
  /** The language's own name, shown in the selector. */
  endonym: string;
  /** BCP 47 tag for `Intl` date and number formatting. */
  intl: string;
  openGraph: string;
  /** The page's `lang`. Einfache Sprache has no tag of its own: to screen
   * readers and hyphenation it is German. */
  lang: string;
  dir: 'ltr' | 'rtl';
  /** First URL segment; German has none. */
  prefix: string;
  /** hreflang, or null for a version search engines cannot tell apart from
   * another by language alone (Einfache Sprache would be a second `de`). */
  hreflang: string | null;
  /** The feed's offer to a browser in this language ("Polski? Czytaj po
   * polsku"), in the language itself: the German page has no catalog for it.
   * Null for the German versions, which are never offered. */
  offer: string | null;
};

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  de: {
    endonym: 'Deutsch',
    intl: 'de-DE',
    openGraph: 'de_DE',
    lang: 'de',
    dir: 'ltr',
    prefix: '',
    hreflang: 'de',
    offer: null,
  },
  // `de-simple` resolves to German in `Intl` (numbers, plurals), which a
  // made-up code such as `einfach` would not; the URL says /einfach instead.
  'de-simple': {
    endonym: 'Einfache Sprache',
    intl: 'de-DE',
    openGraph: 'de_DE',
    lang: 'de',
    dir: 'ltr',
    prefix: '/einfach',
    hreflang: null,
    offer: null,
  },
  en: {
    endonym: 'English',
    intl: 'en-GB',
    openGraph: 'en_GB',
    lang: 'en',
    dir: 'ltr',
    prefix: '/en',
    hreflang: 'en',
    offer: 'English? Read in English',
  },
  pl: {
    endonym: 'Polski',
    intl: 'pl-PL',
    openGraph: 'pl_PL',
    lang: 'pl',
    dir: 'ltr',
    prefix: '/pl',
    hreflang: 'pl',
    offer: 'Polski? Czytaj po polsku',
  },
  tr: {
    endonym: 'Türkçe',
    intl: 'tr-TR',
    openGraph: 'tr_TR',
    lang: 'tr',
    dir: 'ltr',
    prefix: '/tr',
    hreflang: 'tr',
    offer: 'Türkçe? Türkçe oku',
  },
  uk: {
    endonym: 'Українська',
    intl: 'uk-UA',
    openGraph: 'uk_UA',
    lang: 'uk',
    dir: 'ltr',
    prefix: '/uk',
    hreflang: 'uk',
    offer: 'Українська? Читати українською',
  },
  // Plain `ar` (Modern Standard Arabic) with Latin digits, the default, so
  // vote counts and dates read as in the German sources they cite.
  ar: {
    endonym: 'العربية',
    intl: 'ar',
    openGraph: 'ar_AR',
    lang: 'ar',
    dir: 'rtl',
    prefix: '/ar',
    hreflang: 'ar',
    offer: 'العربية؟ اقرأ بالعربية',
  },
};

export function isLocale(value: unknown): value is Locale {
  return LOCALES.includes(value as Locale);
}

/** The locale whose URL prefix is `/{segment}`, if any. */
export function localeFromSegment(segment: string): Locale | undefined {
  return LOCALES.find(
    (locale) =>
      locale !== DEFAULT_LOCALE && LOCALE_INFO[locale].prefix === `/${segment}`,
  );
}
