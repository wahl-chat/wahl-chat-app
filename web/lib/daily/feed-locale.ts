import type { Locale } from '@/i18n/locales';
import type { FeedLocale } from '@/lib/firebase/firebase.types';

/** The languages the jobs store feed, procedure, glossary and speaker texts
 * in: German and `TRANSLATED_LOCALES` in
 * `ingestion/src/ingestion/feed/models.py`. */
export const FEED_LOCALES = [
  'de',
  'de-simple',
  'en',
  'pl',
  'tr',
  'uk',
  'ar',
] as const satisfies readonly FeedLocale[];

/**
 * The stored language a reader of `locale` is shown: their own where the jobs
 * write it, German otherwise. Each text is looked up on its own, so one the
 * jobs have not reached yet shows in German.
 */
export function feedLocale(locale: Locale): FeedLocale {
  return (FEED_LOCALES as readonly string[]).includes(locale)
    ? (locale as FeedLocale)
    : 'de';
}
