import { DEFAULT_LOCALE, type Locale } from '@/i18n/locales';
import deMessages from '@/messages/de';
import enMessages from '@/messages/en';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';

const MESSAGES = { de: deMessages, en: enMessages } satisfies Record<
  Locale,
  unknown
>;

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
