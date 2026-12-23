import { LOCALE_INFO, type Locale } from '@/i18n/locales';
import arProcedures from '@/messages/ar/procedures.json';
import deSimpleProcedures from '@/messages/de-simple/procedures.json';
import deProcedures from '@/messages/de/procedures.json';
import enProcedures from '@/messages/en/procedures.json';
import plProcedures from '@/messages/pl/procedures.json';
import trProcedures from '@/messages/tr/procedures.json';
import ukProcedures from '@/messages/uk/procedures.json';
import { createTranslator } from 'next-intl';

/**
 * The timeline is built by pure functions that tests and the chat's anchor
 * card call outside React, so they read the `procedures` catalog through a
 * standalone translator instead of `useTranslations`.
 */

const CATALOGS: Record<Locale, { procedures: typeof deProcedures }> = {
  de: { procedures: deProcedures },
  'de-simple': { procedures: deSimpleProcedures },
  en: { procedures: enProcedures },
  pl: { procedures: plProcedures },
  tr: { procedures: trProcedures },
  uk: { procedures: ukProcedures },
  ar: { procedures: arProcedures },
};

function create(locale: Locale) {
  return createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: 'procedures',
  });
}

export type ProceduresT = ReturnType<typeof create>;

const translators = new Map<Locale, ProceduresT>();

export function proceduresT(locale: Locale): ProceduresT {
  let t = translators.get(locale);
  if (!t) {
    t = create(locale);
    translators.set(locale, t);
  }
  return t;
}

/** The DIP fields whose closed vocabularies the site shows. */
export type DipVocabulary =
  | 'vorgangstyp'
  | 'beratungsstand'
  | 'stage'
  | 'initiative';

/** The catalog key of a DIP value: "Erledigt durch Ablauf der Wahlperiode"
 * → "erledigt_durch_ablauf_der_wahlperiode". Keys cannot hold the dots,
 * slashes and spaces DIP's values do. */
export function dipKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// The keys are built at runtime, so they cannot be checked against the
// catalog's type; `has` guards every lookup instead.
type LooseT = { (key: string): string; has(key: string): boolean };

/** A DIP value in the reader's language; null when the catalog does not
 * know it. */
export function dipLabelOrNull(
  vocabulary: DipVocabulary,
  value: string,
  locale: Locale,
): string | null {
  const t = proceduresT(locale) as unknown as LooseT;
  const key = `dip.${vocabulary}.${dipKey(value)}`;
  return t.has(key) ? t(key) : null;
}

/** A DIP value in the reader's language; DIP's own German for a value the
 * catalog does not know yet. */
export function dipLabel(
  vocabulary: DipVocabulary,
  value: string,
  locale: Locale,
): string {
  return dipLabelOrNull(vocabulary, value, locale) ?? value;
}

/** "24.09." / "24/09": a step's day in the timeline and its questions. */
export function shortDay(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** "24.09.26" / "24/09/26". */
export function shortDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}
