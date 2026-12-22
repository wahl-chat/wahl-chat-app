import type { Locale } from '@/i18n/locales';

type Wordmark = {
  /** File stem under `/images/hallo-politik/`: `hallo-politik_{stem}_{light|dark}.svg`
   * and `og_{stem}.png`. */
  stem: string;
  /** The SVG's viewBox size: the greeting's bubble, and so the aspect
   * ratio, differs between languages. */
  width: number;
  height: number;
};

/**
 * The Hallo Politik wordmark greets in the page's language. Einfache Sprache
 * greets in German.
 */
const WORDMARKS: Record<Locale, Wordmark> = {
  de: { stem: 'de', width: 1450, height: 704.5 },
  'de-simple': { stem: 'de', width: 1450, height: 704.5 },
  en: { stem: 'en', width: 1450, height: 704.5 },
  pl: { stem: 'pl', width: 1450, height: 788.5 },
  tr: { stem: 'tr', width: 1420.76, height: 599.25 },
  uk: { stem: 'uk', width: 1445.59, height: 688.62 },
  ar: { stem: 'ar', width: 1450, height: 770 },
};

const DIR = '/images/hallo-politik';

export function wordmark(locale: Locale) {
  const { stem, width, height } = WORDMARKS[locale];
  return {
    light: `${DIR}/hallo-politik_${stem}_light.svg`,
    dark: `${DIR}/hallo-politik_${stem}_dark.svg`,
    width,
    height,
  };
}

/** The 1200×630 link-preview image, a path from the site root. */
export function wordmarkPreviewPath(locale: Locale): string {
  return `${DIR}/og_${WORDMARKS[locale].stem}.png`;
}
