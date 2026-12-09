import 'server-only';

import { LOCALES, type Locale } from '@/i18n/locales';
import type { PushMessage } from './messages';

/** One message per language the site speaks, built before a send so each
 * subscriber gets theirs. The send routes run outside any page, so `build`
 * reads its texts with `getTranslations({ locale })`. */
export async function messagesByLocale(
  build: (locale: Locale) => Promise<PushMessage>,
): Promise<Record<Locale, PushMessage>> {
  const entries = await Promise.all(
    LOCALES.map(async (locale) => [locale, await build(locale)] as const),
  );
  return Object.fromEntries(entries) as Record<Locale, PushMessage>;
}
