import { DEFAULT_LOCALE, type Locale, isLocale } from '@/i18n/locales';
import arChat from '@/messages/ar/chat.json';
import deSimpleChat from '@/messages/de-simple/chat.json';
import deChat from '@/messages/de/chat.json';
import enChat from '@/messages/en/chat.json';
import plChat from '@/messages/pl/chat.json';
import trChat from '@/messages/tr/chat.json';
import ukChat from '@/messages/uk/chat.json';
import { createTranslator } from 'next-intl';

/**
 * Store actions run outside React, so they cannot reach `useTranslations`.
 * Their toasts read the `chat.store` catalog through a standalone translator
 * instead, in the language the page was rendered in (`<html data-locale>`, set
 * from the route's locale).
 */

const CATALOGS: Record<Locale, { chat: typeof deChat }> = {
  de: { chat: deChat },
  'de-simple': { chat: deSimpleChat },
  en: { chat: enChat },
  pl: { chat: plChat },
  tr: { chat: trChat },
  uk: { chat: ukChat },
  ar: { chat: arChat },
};

export type StoreMessageKey = keyof typeof deChat.store;

/** The language the page was rendered in; also the language chat answers
 * are asked for. Read from `data-locale`, since `lang` cannot tell German
 * from Einfache Sprache. */
export function currentLocale(): Locale {
  if (typeof document === 'undefined') {
    return DEFAULT_LOCALE;
  }
  const locale = document.documentElement.dataset.locale;
  return isLocale(locale) ? locale : DEFAULT_LOCALE;
}

export function storeMessage(key: StoreMessageKey): string {
  const locale = currentLocale();
  const t = createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'chat.store',
  });
  return t(key);
}
