import { LOCALE_COOKIE, type Locale } from '@/i18n/locales';

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/** The cookie that makes the middleware send prefix-less links to `locale`. */
export function rememberedLocaleCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; path=/; max-age=${ONE_YEAR_S}; samesite=lax`;
}
