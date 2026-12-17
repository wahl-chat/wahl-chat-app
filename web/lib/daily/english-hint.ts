import { LOCALE_COOKIE } from '@/i18n/locales';

/**
 * Whether to offer the German feed in English: only to a browser that lists
 * languages and no German among them, and only while the reader has not
 * chosen a language, German included. Many German readers run English
 * browsers but list German as well; Safari names the first language only, so
 * this can be wrong and stays an offer.
 */
export function offersEnglish(
  languages: readonly string[],
  cookies: string,
): boolean {
  const chosen = cookies
    .split(';')
    .some((cookie) => cookie.trim().startsWith(`${LOCALE_COOKIE}=`));
  return (
    !chosen &&
    languages.length > 0 &&
    !languages.some((tag) => /^de\b/i.test(tag))
  );
}
