import { DEFAULT_LOCALE, type Locale, localeFromSegment } from './locales';

/**
 * `/en/session/x` → `{ locale: 'en', prefix: '/en', path: '/session/x' }`.
 * German has no prefix, and a prefix need not be the locale's code
 * (`/einfach` is `de-simple`). The middleware's rules work on `path`, and its
 * redirects put `prefix` back, so a reader keeps their language through
 * legacy links.
 */
export function splitLocalePrefix(pathname: string): {
  locale: Locale;
  prefix: string;
  path: string;
} {
  const first = pathname.split('/')[1];
  const locale = first ? localeFromSegment(first) : undefined;
  if (locale) {
    return {
      locale,
      prefix: `/${first}`,
      path: pathname.slice(first.length + 1) || '/',
    };
  }
  return { locale: DEFAULT_LOCALE, prefix: '', path: pathname };
}
