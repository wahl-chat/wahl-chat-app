import type { Locale } from '@/i18n/locales';
import de from '@/messages/de/push.json';
import en from '@/messages/en/push.json';
import { createTranslator } from 'next-intl';

// The notification texts, for the send routes, which run outside any page.
const CATALOGS: Record<Locale, { push: typeof de }> = {
  de: { push: de },
  en: { push: en },
};

export function pushT(locale: Locale) {
  return createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'push.notification',
  });
}
