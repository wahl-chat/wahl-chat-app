import type { Locale } from '@/i18n/locales';
import de from '@/messages/de/stimmts.json';
import en from '@/messages/en/stimmts.json';
import { createTranslator } from 'next-intl';

/**
 * The game's catalog, for code that runs outside a component: the helpers
 * in lib/stimmts, the share image route and its tests. Components use
 * `useTranslations('stimmts')` like the rest of the site.
 */
const CATALOGS: Record<Locale, { stimmts: typeof de }> = {
  de: { stimmts: de },
  en: { stimmts: en },
};

function create(locale: Locale) {
  return createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'stimmts',
  });
}

export type StimmtsTranslator = ReturnType<typeof create>;

const translators = new Map<Locale, StimmtsTranslator>();

/** One translator per language, made on first use. */
export function stimmtsT(locale: Locale): StimmtsTranslator {
  let translator = translators.get(locale);
  if (!translator) {
    translator = create(locale);
    translators.set(locale, translator);
  }
  return translator;
}

/** The catalog itself, for the share image's font subset. */
export function stimmtsCatalog(locale: Locale): typeof de {
  return CATALOGS[locale].stimmts;
}
