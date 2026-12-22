import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import arMessages from '@/messages/ar';
import deMessages from '@/messages/de';
import deSimpleMessages from '@/messages/de-simple';
import enMessages from '@/messages/en';
import plMessages from '@/messages/pl';
import trMessages from '@/messages/tr';
import ukMessages from '@/messages/uk';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';

const MESSAGES = {
  de: deMessages,
  'de-simple': deSimpleMessages,
  en: enMessages,
  pl: plMessages,
  tr: trMessages,
  uk: ukMessages,
  ar: arMessages,
} satisfies Record<Locale, unknown>;

/** A component as the app renders it: inside the language's catalogs, so
 * render tests can read the text a reader sees. */
export function withIntl(node: ReactNode, locale: Locale = DEFAULT_LOCALE) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={MESSAGES[locale]}
      timeZone="Europe/Berlin"
    >
      {node}
    </NextIntlClientProvider>
  );
}
