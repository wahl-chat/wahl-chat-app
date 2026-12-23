import type { Locale } from '@/i18n/locales';
import ar from '@/messages/ar/stimmts.json';
import deSimple from '@/messages/de-simple/stimmts.json';
import de from '@/messages/de/stimmts.json';
import en from '@/messages/en/stimmts.json';
import pl from '@/messages/pl/stimmts.json';
import tr from '@/messages/tr/stimmts.json';
import uk from '@/messages/uk/stimmts.json';
import { createTranslator } from 'next-intl';

/**
 * The game's catalog, for code that runs outside a component: the helpers
 * in lib/stimmts, the share image route and its tests. Components use
 * `useTranslations('stimmts')` like the rest of the site.
 */
const CATALOGS: Record<Locale, { stimmts: typeof de }> = {
  de: { stimmts: de },
  'de-simple': { stimmts: deSimple },
  en: { stimmts: en },
  pl: { stimmts: pl },
  tr: { stimmts: tr },
  uk: { stimmts: uk },
  ar: { stimmts: ar },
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
