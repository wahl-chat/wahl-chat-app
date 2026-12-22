import { defineRouting } from 'next-intl/routing';
import { DEFAULT_LOCALE, LOCALES, LOCALE_INFO } from './locales';

export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  // German keeps its URLs (wahl.chat/…); every other language is prefixed
  // (wahl.chat/en/…), so links and search results stay language-specific.
  localePrefix: {
    mode: 'as-needed',
    prefixes: Object.fromEntries(
      LOCALES.filter((l) => l !== DEFAULT_LOCALE).map((l) => [
        l,
        LOCALE_INFO[l].prefix,
      ]),
    ) as Record<Exclude<(typeof LOCALES)[number], 'de'>, `/${string}`>,
  },
  // No Accept-Language guessing: many German readers run English browsers,
  // and / must serve the same page to crawlers and visitors. A visitor's own
  // choice is remembered by the LOCALE_COOKIE the middleware honours.
  localeDetection: false,
});
