import { LOCALES, LOCALE_COOKIE, type Locale } from '@/i18n/locales';

/**
 * The language to offer the German feed in, or null: only for a browser that
 * lists languages and no German among them, and only while the reader has not
 * chosen a language, German included. It is the first listed language the
 * site speaks, else English. Many German readers run English browsers but
 * list German as well; Safari names the first language only, so this can be
 * wrong and stays an offer.
 */
export function offeredLocale(
  languages: readonly string[],
  cookies: string,
): Locale | null {
  const chosen = cookies
    .split(';')
    .some((cookie) => cookie.trim().startsWith(`${LOCALE_COOKIE}=`));
  if (
    chosen ||
    languages.length === 0 ||
    languages.some((tag) => /^de\b/i.test(tag))
  ) {
    return null;
  }
  for (const tag of languages) {
    const primary = tag.split('-')[0].toLowerCase();
    const match = LOCALES.find((locale) => locale === primary);
    if (match) return match;
  }
  return 'en';
}
